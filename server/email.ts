import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { eq } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import {
  auditLogs,
  candidateProfiles,
  emailLogs,
  notifications,
  settings,
  users,
} from '../src/db/schema.ts';
import { ensureSeeded } from '../src/db/seed.ts';
import type { EmailLogEntry } from '../src/types.ts';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function genId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function rowToEmailLog(r: typeof emailLogs.$inferSelect): EmailLogEntry {
  return {
    id: r.id,
    recipientUserId: r.recipientUserId,
    recipientEmail: r.recipientEmail,
    recipientName: r.recipientName,
    subject: r.subject,
    body: r.body,
    status: (r.status as EmailLogEntry['status']) || 'logged',
    provider: r.provider,
    triggerType: (r.triggerType as EmailLogEntry['triggerType']) || 'weekly_auto',
    createdAt: r.createdAt,
  };
}

function getSmtpTransporter() {
  const smtpUrl = process.env.SMTP_URL?.trim();
  if (smtpUrl) {
    return {
      transporter: nodemailer.createTransport(smtpUrl),
      provider: 'smtp-url',
    };
  }
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  if (host && user && pass) {
    const port = Number(process.env.SMTP_PORT || 587);
    const secure = process.env.SMTP_SECURE === 'true' || port === 465;
    return {
      transporter: nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass },
      }),
      provider: `smtp:${host}`,
    };
  }
  return null;
}

export async function sendAvailabilityReminderEmail(params: {
  recipientEmail: string;
  recipientName: string;
  previousMnc: string;
  noticePeriodDays: number;
  lastWorkingDay: string;
  daysSinceUpdate: number;
}): Promise<{
  status: 'sent' | 'logged' | 'failed';
  provider: string;
  subject: string;
  body: string;
}> {
  const appUrl =
    process.env.APP_URL && /^https?:\/\//i.test(process.env.APP_URL)
      ? process.env.APP_URL
      : 'https://hireginie.ai';

  const firstName = (params.recipientName || 'Candidate').split(' ')[0];
  const mncNote = params.previousMnc ? ` (${params.previousMnc})` : '';
  const noticeText =
    params.noticePeriodDays === 0 ? 'Immediate Joiner (0 days)' : `${params.noticePeriodDays} days`;
  const lwdText = params.lastWorkingDay || 'Not set yet';

  const subject = `Action Required: Confirm your Weekly Availability on Hireginie AI`;
  const body = [
    `Hi ${firstName},`,
    ``,
    `It has been ${Math.max(7, Math.floor(params.daysSinceUpdate))} day(s) since you last confirmed your availability on Hireginie AI — the neighborhood job network connecting local talent with nearby hiring teams${mncNote}.`,
    ``,
    `Nearby recruiters filter for verified immediate & short-notice candidates. Please review and confirm your current status so your profile stays prioritized:`,
    `• Current Notice Period: ${noticeText}`,
    `• Last Working Day: ${lwdText}`,
    ``,
    `Update in 1 click here: ${appUrl}`,
    ``,
    `— Hireginie AI Talent Operations`,
  ].join('\n');

  const smtp = getSmtpTransporter();
  if (!smtp) {
    return {
      status: 'logged',
      provider: 'hireginie-inapp-mailer',
      subject,
      body,
    };
  }

  try {
    const from = process.env.SMTP_FROM?.trim() || 'Hireginie AI Alerts <alerts@hireginie.ai>';
    await smtp.transporter.sendMail({
      from,
      to: params.recipientEmail,
      subject,
      text: body,
      html: body
        .split('\n')
        .map((line) => (line ? `<p style="margin:0 0 8px 0;font-family:sans-serif;font-size:14px;color:#111827;">${line}</p>` : '<br/>'))
        .join(''),
    });
    return {
      status: 'sent',
      provider: smtp.provider,
      subject,
      body,
    };
  } catch (err) {
    console.error('Failed sending weekly availability reminder email:', err);
    return {
      status: 'failed',
      provider: smtp.provider,
      subject,
      body,
    };
  }
}

export async function runWeeklyAvailabilityReminderSweep(
  triggerType: 'weekly_auto' | 'manual_admin' = 'weekly_auto'
): Promise<{
  checkedCount: number;
  staleCount: number;
  sentCount: number;
  skippedCount: number;
  emails: EmailLogEntry[];
}> {
  await ensureSeeded();

  const settingsRows = await db.select().from(settings).where(eq(settings.id, 'global')).limit(1);
  const globalSettings = settingsRows[0];
  if (triggerType === 'weekly_auto' && globalSettings && !globalSettings.emailAlertsEnabled) {
    return { checkedCount: 0, staleCount: 0, sentCount: 0, skippedCount: 0, emails: [] };
  }

  const [allUsers, allProfiles] = await Promise.all([
    db.select().from(users),
    db.select().from(candidateProfiles),
  ]);

  const userMap = new Map(allUsers.map((u) => [u.id, u]));
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  let checkedCount = 0;
  let staleCount = 0;
  let sentCount = 0;
  let skippedCount = 0;
  const createdLogs: EmailLogEntry[] = [];

  for (const prof of allProfiles) {
    const u = userMap.get(prof.userId);
    if (!u || u.role !== 'candidate' || u.status === 'suspended') continue;
    checkedCount++;

    const lastConfirmedStr = prof.availabilityConfirmedAt || prof.updatedAt || prof.createdAt;
    const lastConfirmedMs = Date.parse(lastConfirmedStr);
    const ageMs = Number.isFinite(lastConfirmedMs) ? nowMs - lastConfirmedMs : SEVEN_DAYS_MS + 1;
    if (ageMs < SEVEN_DAYS_MS) continue;

    staleCount++;

    // Prevent repeat emails within 7 days for auto sweeps (or within 10 minutes for manual admin test runs)
    const lastRemMs = prof.lastReminderSentAt ? Date.parse(prof.lastReminderSentAt) : 0;
    const minCooldownMs = triggerType === 'weekly_auto' ? SEVEN_DAYS_MS : 60 * 1000;
    if (lastRemMs && nowMs - lastRemMs < minCooldownMs) {
      skippedCount++;
      continue;
    }

    const daysSinceUpdate = ageMs / (24 * 60 * 60 * 1000);
    const emailRes = await sendAvailabilityReminderEmail({
      recipientEmail: prof.email || u.email,
      recipientName: prof.fullName || u.name,
      previousMnc: prof.previousMnc,
      noticePeriodDays: prof.noticePeriodDays,
      lastWorkingDay: prof.lastWorkingDay,
      daysSinceUpdate,
    });

    const logId = genId('email');
    const [insertedLog] = await db
      .insert(emailLogs)
      .values({
        id: logId,
        recipientUserId: u.id,
        recipientEmail: prof.email || u.email,
        recipientName: prof.fullName || u.name,
        subject: emailRes.subject,
        body: emailRes.body,
        status: emailRes.status,
        provider: emailRes.provider,
        triggerType,
        createdAt: nowIso,
      })
      .returning();

    createdLogs.push(rowToEmailLog(insertedLog));

    await db
      .update(candidateProfiles)
      .set({ lastReminderSentAt: nowIso })
      .where(eq(candidateProfiles.id, prof.id));

    await db.insert(notifications).values({
      id: genId('notif'),
      userId: u.id,
      title: 'Weekly Check-In: Update Notice Period & Last Working Day',
      body: `An availability reminder email was sent to ${prof.email || u.email}. Confirm your notice period & last working day so recruiters know you can join immediately.`,
      category: 'system',
      read: false,
      linkView: 'discover',
      createdAt: nowIso,
    });

    await db.insert(auditLogs).values({
      id: genId('aud'),
      actorId: 'system',
      actorEmail: 'scheduler@hireginie.ai',
      actorRole: 'system',
      action: 'availability.weeklyReminder',
      entity: 'CandidateProfile',
      entityId: prof.id,
      detail: `Sent weekly Notice Period / LWD reminder (${emailRes.status}) to ${prof.email || u.email}`,
      createdAt: nowIso,
    });

    sentCount++;
  }

  return { checkedCount, staleCount, sentCount, skippedCount, emails: createdLogs };
}

function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function sendPasswordResetEmail(params: {
  recipientEmail: string;
  recipientName: string;
  code: string;
  purpose: 'reset' | 'verify_set';
}): Promise<{
  status: 'sent' | 'logged' | 'failed';
  provider: string;
  subject: string;
  body: string;
}> {
  const firstName = (params.recipientName || 'there').split(' ')[0];
  const isVerifySet = params.purpose === 'verify_set';
  const subject = isVerifySet
    ? 'Your Hireginie AI verification code to set a password'
    : 'Your Hireginie AI password reset code';

  const body = [
    `Hi ${firstName},`,
    ``,
    isVerifySet
      ? `Use this 6-digit verification code to set a password for your Hireginie AI account:`
      : `Use this 6-digit verification code to reset your Hireginie AI password:`,
    ``,
    `Code: ${params.code}`,
    ``,
    `This code expires in 15 minutes. If you did not request this, you can safely ignore this email.`,
    ``,
    `— Hireginie AI`,
  ].join('\n');

  const safeBody = [
    `Hi ${firstName},`,
    ``,
    isVerifySet
      ? `A verification code was requested to set a password for your Hireginie AI account (expires in 15 minutes).`
      : `A password reset code was requested for your Hireginie AI account (expires in 15 minutes).`,
    ``,
    `— Hireginie AI`,
  ].join('\n');

  const smtp = getSmtpTransporter();
  if (!smtp) {
    return {
      status: 'logged',
      provider: 'hireginie-inapp-mailer',
      subject,
      body: safeBody,
    };
  }

  try {
    const from = process.env.SMTP_FROM?.trim() || 'Hireginie AI <alerts@hireginie.ai>';
    const html = body
      .split('\n')
      .map((line) =>
        line
          ? line.startsWith('Code: ')
            ? `<p style="margin:12px 0;font-family:monospace;font-size:22px;font-weight:700;letter-spacing:4px;color:#18273A;">${escapeHtml(line.replace('Code: ', ''))}</p>`
            : `<p style="margin:0 0 8px 0;font-family:sans-serif;font-size:14px;color:#111827;">${escapeHtml(line)}</p>`
          : '<br/>'
      )
      .join('');

    await smtp.transporter.sendMail({
      from,
      to: params.recipientEmail,
      subject,
      text: body,
      html,
    });
    return {
      status: 'sent',
      provider: smtp.provider,
      subject,
      body: safeBody,
    };
  } catch (err) {
    console.error('Failed sending password reset email:', err);
    return {
      status: 'failed',
      provider: smtp.provider,
      subject,
      body: safeBody,
    };
  }
}

