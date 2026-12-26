import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { WebSocketServer, WebSocket } from 'ws';
import { Modality, type LiveServerMessage } from '@google/genai';
import { db, isExternalPostgresConfigured } from './src/db/index.ts';
import {
  applications,
  auditLogs,
  candidateProfiles,
  companies,
  credits,
  emailLogs,
  jobs,
  messages,
  settings,
  supportQueries,
  threads,
  users,
} from './src/db/schema.ts';
import { ensureSeeded } from './src/db/seed.ts';
import { getOrCreateUser } from './src/db/users.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  getAdminMfaConfig,
  getConfiguredAdminEmail,
  getEnvAdminPassword,
  hashAdminPassword,
  hashMfaAnswer,
  hashResetCode,
  normalizeMfaAnswer,
  signAdminMfaExportToken,
  signAdminSessionToken,
  signUserSessionToken,
  verifyAdminMfaExportToken,
  verifyAdminPasswordHash,
  verifyAdminSessionToken,
  verifyMfaAnswer,
  verifyPlainPasswordConstantTime,
  verifyResetCode,
  verifyUserSessionToken,
} from './server/adminAuth.ts';
import {
  buildAllDataExcelBuffer,
  buildAuditExcelBuffer,
  buildTableCsv,
} from './server/adminExport.ts';
import {
  reverseGeocodeLocation,
  suggestLocations,
} from './server/geo.ts';
import {
  runWeeklyAvailabilityReminderSweep,
  sendPasswordResetEmail,
} from './server/email.ts';
import { handleRpcAction } from './server/rpc.ts';
import {
  exploreLocationWithMapsGrounding,
  generateCompleteJdlWithGemini,
  generateJobDescriptionWithGemini,
  getGeminiClient,
  LIVE_MODEL,
  parseDocumentWithGemini,
  parseJobDescriptionWithGemini,
  reverseGeocodeCityWithGemini,
  runScopedAssistantWithGemini,
  suggestScreeningQuestionsWithGemini,
  transcribeAudioWithGemini,
} from './server/gemini.ts';
import {
  connectOrCreateSheet,
  getSavedSheetConnection,
  previewSheetData,
  pullSheetUpdatesToDb,
  pushDatabaseToSheet,
} from './server/sheets.ts';
import type { User, UserRole } from './src/types.ts';

dotenv.config();

async function resolveAppUserFromRequest(
  req: AuthRequest,
  extra?: { requestedRole?: UserRole; companyName?: string }
): Promise<User> {
  const decoded = req.user;
  if (!decoded) {
    throw Object.assign(new Error('Unauthorized'), { statusCode: 401 });
  }
  return getOrCreateUser({
    uid: decoded.uid,
    email: decoded.email || `${decoded.uid}@hireginie.local`,
    name: decoded.name,
    avatarUrl: decoded.picture,
    requestedRole: extra?.requestedRole,
    companyName: extra?.companyName,
  });
}

async function getSettingsRow() {
  await ensureSeeded();
  const rows = await db.select().from(settings).where(eq(settings.id, 'global')).limit(1);
  return (
    rows[0] || {
      id: 'global',
      adminEmails: getConfiguredAdminEmail(),
      adminPasswordHash: '',
      demoMode: true,
      premiumCreditsDefault: 5,
      assistantEnabled: true,
      emailAlertsEnabled: false,
      llmProvider: 'gemini',
    }
  );
}

async function buildScopedContextSummary(user: User): Promise<string> {
  if (user.role === 'candidate') {
    const [profRows, myApps, liveJobs] = await Promise.all([
      db
        .select()
        .from(candidateProfiles)
        .where(eq(candidateProfiles.userId, user.id))
        .limit(1),
      db.select().from(applications).where(eq(applications.candidateId, user.id)),
      db.select().from(jobs).where(eq(jobs.status, 'live')).limit(30),
    ]);
    const prof = profRows[0];
    const jobTitleMap = new Map(liveJobs.map((j) => [j.id, j.title]));
    return JSON.stringify({
      profileCompleteness: prof?.completeness ?? 0,
      skills: prof?.skills ?? [],
      city: prof?.city ?? '',
      noticePeriodDays: prof?.noticePeriodDays ?? 30,
      applications: myApps.map((a) => ({
        jobId: a.jobId,
        jobTitle: jobTitleMap.get(a.jobId) || a.jobId,
        stage: a.stage,
        applyLink: `/?job=${a.jobId}`,
      })),
      liveJobs: liveJobs.map((j) => ({
        id: j.id,
        title: j.title,
        company: j.hideCompany ? 'Confidential Company' : j.companyName,
        locations: j.locations,
        workMode: j.workMode,
        experience: `${j.minExp} - ${j.maxExp} years`,
        skills: j.skills,
        applyLink: `/?job=${j.id}`,
      })),
    });
  }

  if (user.role === 'recruiter') {
    const [allJobs, allApps, creditRows] = await Promise.all([
      db.select().from(jobs),
      db.select().from(applications),
      db.select().from(credits).where(eq(credits.userId, user.id)).limit(1),
    ]);
    const myJobs = allJobs.filter(
      (j) =>
        j.recruiterId === user.id ||
        (user.companyId && j.companyId === user.companyId)
    );
    const myJobIds = new Set(myJobs.map((j) => j.id));
    const myApps = allApps.filter((a) => myJobIds.has(a.jobId) || a.recruiterId === user.id);
    return JSON.stringify({
      premiumCredits: creditRows[0]?.balance ?? 0,
      jobs: myJobs.map((j) => ({
        id: j.id,
        title: j.title,
        locations: j.locations,
        status: j.status,
        openings: j.openings,
        applyLink: `/?job=${j.id}`,
      })),
      applicantCount: myApps.length,
      shortlistedCount: myApps.filter((a) => a.stage === 'shortlisted').length,
    });
  }

  const [allUsers, liveJobs, allQueries] = await Promise.all([
    db.select().from(users),
    db.select().from(jobs).where(eq(jobs.status, 'live')).limit(30),
    db.select().from(supportQueries),
  ]);
  return JSON.stringify({
    totalUsers: allUsers.length,
    liveJobsCount: liveJobs.length,
    liveJobs: liveJobs.map((j) => ({
      id: j.id,
      title: j.title,
      locations: j.locations,
      workMode: j.workMode,
      applyLink: `/?job=${j.id}`,
    })),
    openSupportQueries: allQueries.filter((q) => q.status !== 'resolved').length,
  });
}

function resolvePublicBaseUrl(req: express.Request): string {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && /^https?:\/\/[^/\s]+/i.test(configured) && !configured.includes('MY_APP_URL')) {
    return configured;
  }
  const proto = req.get('x-forwarded-proto')?.split(',')[0]?.trim() || req.protocol || 'https';
  const host = req.get('x-forwarded-host')?.split(',')[0]?.trim() || req.get('host') || 'hireginie.ai';
  return `${proto}://${host}`;
}

async function bootstrap() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self)');
    next();
  });
  app.use(express.json({ limit: '10mb' }));
  app.use(express.text({ type: 'text/plain', limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, data: { service: 'Hireginie Job Board', version: '2.0.0' } });
  });

  app.get('/api/geo/suggest', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim().slice(0, 120);
      const items = await suggestLocations(q);
      res.json({ ok: true, data: { suggestions: items } });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Location search unavailable.' });
    }
  });

  app.get('/api/geo/reverse', async (req, res) => {
    try {
      const lat = Number(req.query.lat);
      const lng = Number(req.query.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
        return res.status(400).json({ ok: false, error: 'Valid latitude and longitude are required.' });
      }
      const data = await reverseGeocodeLocation(lat, lng);
      res.json({ ok: true, data });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Could not detect location.' });
    }
  });

  app.get('/api/public/landing', async (_req, res) => {
    try {
      await ensureSeeded();
      const [liveJobs, allCompanies, allProfiles] = await Promise.all([
        db.select().from(jobs).where(eq(jobs.status, 'live')),
        db.select().from(companies),
        db.select().from(candidateProfiles),
      ]);

      const sortedJobs = [...liveJobs].sort((a, b) =>
        String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt))
      );

      const sanitizedJobs = sortedJobs.slice(0, 24).map((j) => ({
        id: j.id,
        title: j.title,
        designation: j.hideDesignation ? j.title : j.designation,
        companyName: j.hideCompany ? 'Confidential Company' : j.companyName,
        hideCompany: Boolean(j.hideCompany),
        function: j.function,
        industry: j.industry,
        employmentType: j.employmentType,
        workMode: j.workMode,
        locations: Array.isArray(j.locations) ? j.locations : [],
        openings: j.openings,
        minExp: j.minExp,
        maxExp: j.maxExp,
        minSalary: j.hideBudget ? 0 : j.minSalary,
        maxSalary: j.hideBudget ? 0 : j.maxSalary,
        hideBudget: Boolean(j.hideBudget),
        skills: Array.isArray(j.skills) ? j.skills.slice(0, 6) : [],
        description: j.description,
        postingType: j.postingType,
        updatedAt: j.updatedAt,
      }));

      const citySet = new Set<string>();
      for (const j of liveJobs) {
        for (const loc of j.locations || []) {
          const clean = String(loc || '').trim();
          if (clean) citySet.add(clean);
        }
      }
      for (const p of allProfiles) {
        const clean = String(p.city || '').trim();
        if (clean) citySet.add(clean);
      }

      const curatedHubs = [
        { name: 'Indiranagar', city: 'Bengaluru', highlight: 'Metro corridor · Product & AI teams' },
        { name: 'Koramangala', city: 'Bengaluru', highlight: 'Startup blocks · Walkable studios' },
        { name: 'Whitefield', city: 'Bengaluru', highlight: 'Purple Line tech parks' },
        { name: 'HSR Layout', city: 'Bengaluru', highlight: 'Engineering studios · Outer Ring access' },
        { name: 'BKC', city: 'Mumbai', highlight: 'Fintech & enterprise headquarters' },
        { name: 'HITEC City', city: 'Hyderabad', highlight: 'Cloud & platform engineering hubs' },
      ];

      const hubs = curatedHubs.map((hub) => {
        const needle = hub.name.toLowerCase();
        const cityNeedle = hub.city.toLowerCase();
        const exactCount = liveJobs.filter((j) =>
          (j.locations || []).some((loc) => loc.toLowerCase().includes(needle))
        ).length;
        const cityCount = liveJobs.filter((j) =>
          (j.locations || []).some((loc) => loc.toLowerCase().includes(cityNeedle))
        ).length;
        const verifiedCandidates = allProfiles.filter(
          (p) =>
            p.city.toLowerCase().includes(needle) ||
            p.city.toLowerCase().includes(cityNeedle) ||
            (p.preferredCities || []).some(
              (c) => c.toLowerCase().includes(needle) || c.toLowerCase().includes(cityNeedle)
            )
        ).length;
        return {
          name: hub.name,
          city: hub.city,
          highlight: hub.highlight,
          liveRoles: exactCount || cityCount,
          localCandidates: verifiedCandidates,
        };
      });

      res.json({
        ok: true,
        data: {
          jobs: sanitizedJobs,
          hubs,
          stats: {
            liveJobs: liveJobs.length,
            companies: allCompanies.length,
            verifiedProfessionals: allProfiles.length,
            cities: Math.max(citySet.size, 1),
          },
        },
      });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Failed to load public landing data.' });
    }
  });

  app.get('/robots.txt', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    res.type('text/plain; charset=utf-8');
    res.send(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /api/',
        'Disallow: /ws/',
        '',
        `Sitemap: ${baseUrl}/sitemap.xml`,
      ].join('\n')
    );
  });

  app.get('/sitemap.xml', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    const lastmod = new Date().toISOString().slice(0, 10);
    res.type('application/xml; charset=utf-8');
    res.send(
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
        `  <url>\n` +
        `    <loc>${baseUrl}/</loc>\n` +
        `    <lastmod>${lastmod}</lastmod>\n` +
        `    <changefreq>daily</changefreq>\n` +
        `    <priority>1.0</priority>\n` +
        `  </url>\n` +
        `</urlset>`
    );
  });

  const adminAuthAttempts = new Map<string, { count: number; resetAt: number }>();
  const ADMIN_RATE_WINDOW_MS = 10 * 60 * 1000;
  const ADMIN_RATE_MAX = 12;

  const isAdminRateLimited = (ip: string): boolean => {
    const now = Date.now();
    const rec = adminAuthAttempts.get(ip);
    if (!rec || rec.resetAt <= now) {
      return false;
    }
    return rec.count >= ADMIN_RATE_MAX;
  };

  const recordAdminAuthFailure = (ip: string) => {
    const now = Date.now();
    const rec = adminAuthAttempts.get(ip);
    if (!rec || rec.resetAt <= now) {
      adminAuthAttempts.set(ip, { count: 1, resetAt: now + ADMIN_RATE_WINDOW_MS });
    } else {
      rec.count += 1;
    }
  };

  app.get('/api/auth/admin-status', async (_req, res) => {
    try {
      const row = await getSettingsRow();
      const envPass = getEnvAdminPassword();
      const source = envPass
        ? 'env'
        : row.adminPasswordHash
        ? 'claimed'
        : 'unclaimed';
      res.json({
        ok: true,
        data: {
          configured: source !== 'unclaimed',
          source,
          ...(source === 'unclaimed' ? { email: getConfiguredAdminEmail() } : {}),
        },
      });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Failed to check admin status.' });
    }
  });

  app.post('/api/auth/admin-setup', async (req, res) => {
    try {
      const clientIp = req.ip || 'unknown';
      if (isAdminRateLimited(clientIp)) {
        res.status(429).json({ ok: false, error: 'Too many attempts. Try again later.' });
        return;
      }
      await ensureSeeded();
      const envPass = getEnvAdminPassword();
      if (envPass) {
        res.status(409).json({
          ok: false,
          error: 'Admin password is already configured via environment secrets.',
        });
        return;
      }
      const { email, password } = req.body || {};
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanPass = String(password || '');
      const expectedEmail = getConfiguredAdminEmail();

      if (cleanEmail !== expectedEmail) {
        recordAdminAuthFailure(clientIp);
        res.status(403).json({
          ok: false,
          error: 'Invalid admin email for setup.',
        });
        return;
      }
      if (cleanPass.length < 8) {
        res.status(400).json({
          ok: false,
          error: 'Choose an admin password with at least 8 characters.',
        });
        return;
      }

      const newHash = hashAdminPassword(cleanPass);
      const updated = await db
        .update(settings)
        .set({ adminPasswordHash: newHash })
        .where(and(eq(settings.id, 'global'), eq(settings.adminPasswordHash, '')))
        .returning({ id: settings.id });

      if (updated.length === 0) {
        res.status(409).json({
          ok: false,
          error: 'Admin password has already been claimed. Please sign in instead.',
        });
        return;
      }

      adminAuthAttempts.delete(clientIp);
      const token = signAdminSessionToken(expectedEmail);
      res.json({ ok: true, data: { token, email: expectedEmail } });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Admin setup failed.' });
    }
  });

  app.post('/api/auth/admin-login', async (req, res) => {
    try {
      const clientIp = req.ip || 'unknown';
      if (isAdminRateLimited(clientIp)) {
        res.status(429).json({ ok: false, error: 'Too many sign-in attempts. Try again later.' });
        return;
      }
      const row = await getSettingsRow();
      const { email, password } = req.body || {};
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanPass = String(password || '');
      const expectedEmail = getConfiguredAdminEmail();

      if (!cleanEmail || !cleanPass) {
        res.status(400).json({ ok: false, error: 'Email and password are required.' });
        return;
      }

      const envPass = getEnvAdminPassword();
      if (!envPass && !row.adminPasswordHash) {
        res.status(409).json({
          ok: false,
          error: 'Admin password has not been claimed yet. Complete first-run setup first.',
        });
        return;
      }

      const emailValid = cleanEmail === expectedEmail;
      const passValid = envPass
        ? verifyPlainPasswordConstantTime(cleanPass, envPass)
        : verifyAdminPasswordHash(cleanPass, row.adminPasswordHash);

      if (!emailValid || !passValid) {
        recordAdminAuthFailure(clientIp);
        res.status(401).json({ ok: false, error: 'Invalid admin email or password.' });
        return;
      }

      adminAuthAttempts.delete(clientIp);
      const token = signAdminSessionToken(expectedEmail);
      res.json({ ok: true, data: { token, email: expectedEmail } });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Admin sign-in failed.' });
    }
  });

  // ---- Admin 2-Question MFA & Secure Data Export Endpoints ----
  const adminMfaAttempts = new Map<string, { count: number; resetAt: number }>();
  const isMfaRateLimited = (key: string) => {
    const rec = adminMfaAttempts.get(key);
    if (!rec) return false;
    if (rec.resetAt < Date.now()) {
      adminMfaAttempts.delete(key);
      return false;
    }
    return rec.count >= 5;
  };
  const recordMfaFailure = (key: string) => {
    const now = Date.now();
    const rec = adminMfaAttempts.get(key);
    if (!rec || rec.resetAt < now) {
      adminMfaAttempts.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
    } else {
      rec.count += 1;
    }
  };

  // --- Email & Password Authentication (Candidate & Recruiter) ---
  const emailAuthRateBuckets = new Map<string, { count: number; resetAt: number }>();
  const isValidEmailAddress = (raw: string): boolean =>
    /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw);

  const checkEmailRateLimit = (
    key: string,
    maxRequests: number,
    windowMs = 15 * 60 * 1000
  ): boolean => {
    const now = Date.now();
    const rec = emailAuthRateBuckets.get(key);
    if (!rec || rec.resetAt < now) {
      emailAuthRateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    if (rec.count >= maxRequests) return false;
    rec.count += 1;
    return true;
  };

  const isReservedAdminEmail = (
    cleanEmail: string,
    settingsRow: { adminEmails?: string | null }
  ): boolean => {
    if (cleanEmail === getConfiguredAdminEmail()) return true;
    const list = String(settingsRow.adminEmails || '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    return list.includes(cleanEmail);
  };

  app.post('/api/auth/email/check', async (req, res) => {
    try {
      await ensureSeeded();
      const email = String(req.body?.email || '').trim().toLowerCase();
      if (!isValidEmailAddress(email)) {
        res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
        return;
      }
      const ipKey = `chk:${req.ip || 'ip'}`;
      if (!checkEmailRateLimit(ipKey, 40, 10 * 60 * 1000)) {
        res.status(429).json({ ok: false, error: 'Too many requests. Please wait a few minutes.' });
        return;
      }

      const globalSettings = await getSettingsRow();
      if (isReservedAdminEmail(email, globalSettings)) {
        res.json({
          ok: true,
          data: { mode: 'admin_redirect', exists: true, hasPassword: true },
        });
        return;
      }

      const existingRows = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      if (existingRows.length === 0) {
        res.json({
          ok: true,
          data: { mode: 'set_password', exists: false, hasPassword: false },
        });
        return;
      }

      const existing = existingRows[0];
      if (existing.role === 'admin') {
        res.json({
          ok: true,
          data: { mode: 'admin_redirect', exists: true, hasPassword: true },
        });
        return;
      }
      if (existing.status === 'suspended') {
        res.status(403).json({
          ok: false,
          error: 'This account has been deactivated. Contact support for help.',
        });
        return;
      }
      if (existing.passwordHash) {
        res.json({
          ok: true,
          data: { mode: 'login', exists: true, hasPassword: true },
        });
        return;
      }

      res.json({
        ok: true,
        data: { mode: 'verify_set_password', exists: true, hasPassword: false },
      });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Could not check email.' });
    }
  });

  app.post('/api/auth/email/set-password', async (req, res) => {
    try {
      await ensureSeeded();
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const confirmPassword = String(req.body?.confirmPassword || '');
      const rawName = String(req.body?.name || '').trim().slice(0, 80);
      const companyName = String(req.body?.companyName || '').trim().slice(0, 100);
      const requestedRole: UserRole =
        req.body?.role === 'recruiter' ? 'recruiter' : 'candidate';
      const code = String(req.body?.code || '').trim();

      if (!isValidEmailAddress(email)) {
        res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ ok: false, error: 'Password must be at least 8 characters long.' });
        return;
      }
      if (password.length > 128) {
        res.status(400).json({ ok: false, error: 'Password is too long.' });
        return;
      }
      if (password !== confirmPassword) {
        res.status(400).json({ ok: false, error: 'Passwords do not match.' });
        return;
      }

      const rateKey = `set:${req.ip || 'ip'}:${email}`;
      if (!checkEmailRateLimit(rateKey, 10, 15 * 60 * 1000)) {
        res.status(429).json({ ok: false, error: 'Too many attempts. Please try again later.' });
        return;
      }

      const globalSettings = await getSettingsRow();
      if (isReservedAdminEmail(email, globalSettings)) {
        res.status(403).json({ ok: false, error: 'Admin accounts must sign in from the Admin portal.' });
        return;
      }

      const existingRows = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      const now = new Date().toISOString();

      if (existingRows.length > 0) {
        const existing = existingRows[0];
        if (existing.role === 'admin') {
          res.status(403).json({ ok: false, error: 'Admin accounts must sign in from the Admin portal.' });
          return;
        }
        if (existing.status === 'suspended') {
          res.status(403).json({ ok: false, error: 'This account has been deactivated.' });
          return;
        }
        if (existing.passwordHash) {
          res.status(409).json({
            ok: false,
            error: 'A password is already set for this email. Please sign in or use Forgot password.',
          });
          return;
        }

        // Existing Google-only account: require 6-digit email verification code before attaching a password
        if (!/^\d{6}$/.test(code)) {
          res.status(400).json({
            ok: false,
            error: 'Enter the 6-digit verification code sent to your email, or sign in with Google.',
          });
          return;
        }
        const expiresMs = Date.parse(existing.resetCodeExpiresAt || '');
        if (!existing.resetCodeHash || !Number.isFinite(expiresMs) || expiresMs < Date.now()) {
          res.status(400).json({
            ok: false,
            error: 'Verification code expired. Please request a new code.',
          });
          return;
        }
        if ((existing.resetCodeAttempts || 0) >= 5) {
          res.status(429).json({
            ok: false,
            error: 'Too many invalid codes. Please request a new verification code.',
          });
          return;
        }
        if (!verifyResetCode(email, code, existing.resetCodeHash)) {
          const nextAttempts = (existing.resetCodeAttempts || 0) + 1;
          await db
            .update(users)
            .set({
              resetCodeAttempts: nextAttempts,
              ...(nextAttempts >= 5 ? { resetCodeHash: '', resetCodeExpiresAt: '' } : {}),
            })
            .where(eq(users.id, existing.id));
          res.status(401).json({ ok: false, error: 'Invalid verification code.' });
          return;
        }

        const newHash = hashAdminPassword(password);
        const [updated] = await db
          .update(users)
          .set({
            passwordHash: newHash,
            resetCodeHash: '',
            resetCodeExpiresAt: '',
            resetCodeAttempts: 0,
            lastSeenAt: now,
          })
          .where(eq(users.id, existing.id))
          .returning();

        await db.insert(auditLogs).values({
          id: `aud_${crypto.randomBytes(6).toString('hex')}`,
          actorId: updated.id,
          actorEmail: updated.email,
          actorRole: updated.role,
          action: 'auth.passwordSet',
          entity: 'User',
          entityId: updated.id,
          detail: `Verified email and set password for existing account ${updated.email}`,
          createdAt: now,
        });

        const token = signUserSessionToken({
          id: updated.id,
          uid: updated.uid,
          email: updated.email,
          name: updated.name,
        });
        res.json({ ok: true, data: { token, email: updated.email } });
        return;
      }

      // Brand-new email account creation with salted scrypt password hash
      const uid = `pwd_${crypto.randomUUID()}`;
      const displayName = rawName || email.split('@')[0] || 'Hireginie User';
      const created = await getOrCreateUser({
        uid,
        email,
        name: displayName,
        requestedRole,
        companyName: companyName || undefined,
      });

      const newHash = hashAdminPassword(password);
      await db
        .update(users)
        .set({ passwordHash: newHash, lastSeenAt: now })
        .where(eq(users.id, created.id));

      await db.insert(auditLogs).values({
        id: `aud_${crypto.randomBytes(6).toString('hex')}`,
        actorId: created.id,
        actorEmail: created.email,
        actorRole: created.role,
        action: 'auth.emailSignup',
        entity: 'User',
        entityId: created.id,
        detail: `First-time email & password account created (${created.role})`,
        createdAt: now,
      });

      const token = signUserSessionToken({
        id: created.id,
        uid,
        email: created.email,
        name: created.name,
      });
      res.status(201).json({ ok: true, data: { token, email: created.email } });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Could not set password.' });
    }
  });

  app.post('/api/auth/email/login', async (req, res) => {
    try {
      await ensureSeeded();
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');

      if (!isValidEmailAddress(email) || !password) {
        res.status(400).json({ ok: false, error: 'Email and password are required.' });
        return;
      }

      const rateKey = `login:${req.ip || 'ip'}:${email}`;
      if (!checkEmailRateLimit(rateKey, 10, 15 * 60 * 1000)) {
        res.status(429).json({
          ok: false,
          error: 'Too many sign-in attempts. Please wait 15 minutes and try again.',
        });
        return;
      }

      const globalSettings = await getSettingsRow();
      if (isReservedAdminEmail(email, globalSettings)) {
        res.status(403).json({
          ok: false,
          error: 'Admin accounts must sign in from the Admin portal.',
        });
        return;
      }

      const rows = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      if (rows.length === 0 || !rows[0].passwordHash) {
        res.status(401).json({ ok: false, error: 'Invalid email or password.' });
        return;
      }

      const userRow = rows[0];
      if (userRow.role === 'admin') {
        res.status(403).json({
          ok: false,
          error: 'Admin accounts must sign in from the Admin portal.',
        });
        return;
      }
      if (userRow.status === 'suspended') {
        res.status(403).json({
          ok: false,
          error: 'This account has been deactivated. Contact support for help.',
        });
        return;
      }
      if (!verifyAdminPasswordHash(password, userRow.passwordHash)) {
        res.status(401).json({ ok: false, error: 'Invalid email or password.' });
        return;
      }

      const now = new Date().toISOString();
      await db
        .update(users)
        .set({ lastSeenAt: now })
        .where(eq(users.id, userRow.id));

      await db.insert(auditLogs).values({
        id: `aud_${crypto.randomBytes(6).toString('hex')}`,
        actorId: userRow.id,
        actorEmail: userRow.email,
        actorRole: userRow.role,
        action: 'auth.emailLogin',
        entity: 'User',
        entityId: userRow.id,
        detail: `Signed in with email & password`,
        createdAt: now,
      });

      const token = signUserSessionToken({
        id: userRow.id,
        uid: userRow.uid,
        email: userRow.email,
        name: userRow.name,
      });
      res.json({ ok: true, data: { token, email: userRow.email } });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Sign in failed.' });
    }
  });

  app.post('/api/auth/email/forgot-password', async (req, res) => {
    try {
      await ensureSeeded();
      const email = String(req.body?.email || '').trim().toLowerCase();
      const purpose = req.body?.purpose === 'verify_set' ? 'verify_set' : 'reset';
      if (!isValidEmailAddress(email)) {
        res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
        return;
      }

      const rateKey = `forgot:${req.ip || 'ip'}:${email}`;
      if (!checkEmailRateLimit(rateKey, 5, 15 * 60 * 1000)) {
        res.status(429).json({
          ok: false,
          error: 'Too many code requests. Please wait 15 minutes before trying again.',
        });
        return;
      }

      const globalSettings = await getSettingsRow();
      if (isReservedAdminEmail(email, globalSettings)) {
        res.status(403).json({
          ok: false,
          error: 'Admin passwords are managed in the Admin portal.',
        });
        return;
      }

      const rows = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      // Avoid leaking whether unknown emails are registered
      if (rows.length === 0 || rows[0].role === 'admin' || rows[0].status === 'suspended') {
        res.json({
          ok: true,
          data: {
            sent: true,
            delivery: 'sent',
            message: 'If an account matches this email, a 6-digit verification code has been sent.',
          },
        });
        return;
      }

      const userRow = rows[0];
      const code = String(crypto.randomInt(100000, 1000000));
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();

      await db
        .update(users)
        .set({
          resetCodeHash: hashResetCode(email, code),
          resetCodeExpiresAt: expiresAt,
          resetCodeAttempts: 0,
        })
        .where(eq(users.id, userRow.id));

      const emailRes = await sendPasswordResetEmail({
        recipientEmail: email,
        recipientName: userRow.name,
        code,
        purpose,
      });

      await db.insert(emailLogs).values({
        id: `email_${crypto.randomBytes(6).toString('hex')}`,
        recipientUserId: userRow.id,
        recipientEmail: email,
        recipientName: userRow.name,
        subject: emailRes.subject,
        body: emailRes.body,
        status: emailRes.status,
        provider: emailRes.provider,
        triggerType: 'password_reset',
        createdAt: now.toISOString(),
      });

      await db.insert(auditLogs).values({
        id: `aud_${crypto.randomBytes(6).toString('hex')}`,
        actorId: userRow.id,
        actorEmail: userRow.email,
        actorRole: userRow.role,
        action: purpose === 'verify_set' ? 'auth.verifySetRequested' : 'auth.passwordResetRequested',
        entity: 'User',
        entityId: userRow.id,
        detail: `Password code requested (${emailRes.status})`,
        createdAt: now.toISOString(),
      });

      if (emailRes.status === 'logged') {
        res.json({
          ok: true,
          data: {
            sent: true,
            delivery: 'logged',
            message:
              'Email delivery (SMTP) is not configured yet on this server, so the code could not be emailed. Sign in with Google or configure SMTP to receive reset codes.',
          },
        });
        return;
      }

      if (emailRes.status === 'failed') {
        res.status(502).json({
          ok: false,
          error: 'Could not deliver the verification email right now. Please try again or sign in with Google.',
        });
        return;
      }

      res.json({
        ok: true,
        data: {
          sent: true,
          delivery: 'sent',
          message: `A 6-digit code was sent to ${email}. It expires in 15 minutes.`,
        },
      });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Could not send reset code.' });
    }
  });

  app.post('/api/auth/email/reset-password', async (req, res) => {
    try {
      await ensureSeeded();
      const email = String(req.body?.email || '').trim().toLowerCase();
      const code = String(req.body?.code || '').trim();
      const newPassword = String(req.body?.newPassword || '');
      const confirmPassword = String(req.body?.confirmPassword || '');

      if (!isValidEmailAddress(email)) {
        res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
        return;
      }
      if (!/^\d{6}$/.test(code)) {
        res.status(400).json({ ok: false, error: 'Please enter the 6-digit code from your email.' });
        return;
      }
      if (newPassword.length < 8 || newPassword.length > 128) {
        res.status(400).json({ ok: false, error: 'New password must be between 8 and 128 characters.' });
        return;
      }
      if (newPassword !== confirmPassword) {
        res.status(400).json({ ok: false, error: 'Passwords do not match.' });
        return;
      }

      const rateKey = `reset:${req.ip || 'ip'}:${email}`;
      if (!checkEmailRateLimit(rateKey, 10, 15 * 60 * 1000)) {
        res.status(429).json({
          ok: false,
          error: 'Too many attempts. Please wait 15 minutes and try again.',
        });
        return;
      }

      const globalSettings = await getSettingsRow();
      if (isReservedAdminEmail(email, globalSettings)) {
        res.status(403).json({
          ok: false,
          error: 'Admin passwords must be managed in the Admin portal.',
        });
        return;
      }

      const rows = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      if (rows.length === 0 || rows[0].role === 'admin' || rows[0].status === 'suspended') {
        res.status(401).json({ ok: false, error: 'Invalid or expired reset code.' });
        return;
      }

      const userRow = rows[0];
      const expiresMs = Date.parse(userRow.resetCodeExpiresAt || '');
      if (!userRow.resetCodeHash || !Number.isFinite(expiresMs) || expiresMs < Date.now()) {
        res.status(400).json({ ok: false, error: 'Reset code has expired. Please request a new one.' });
        return;
      }
      if ((userRow.resetCodeAttempts || 0) >= 5) {
        res.status(429).json({ ok: false, error: 'Too many invalid attempts. Please request a new code.' });
        return;
      }
      if (!verifyResetCode(email, code, userRow.resetCodeHash)) {
        const nextAttempts = (userRow.resetCodeAttempts || 0) + 1;
        await db
          .update(users)
          .set({
            resetCodeAttempts: nextAttempts,
            ...(nextAttempts >= 5 ? { resetCodeHash: '', resetCodeExpiresAt: '' } : {}),
          })
          .where(eq(users.id, userRow.id));
        res.status(401).json({ ok: false, error: 'Invalid reset code.' });
        return;
      }

      const now = new Date().toISOString();
      const newHash = hashAdminPassword(newPassword);
      const [updated] = await db
        .update(users)
        .set({
          passwordHash: newHash,
          resetCodeHash: '',
          resetCodeExpiresAt: '',
          resetCodeAttempts: 0,
          lastSeenAt: now,
        })
        .where(eq(users.id, userRow.id))
        .returning();

      await db.insert(auditLogs).values({
        id: `aud_${crypto.randomBytes(6).toString('hex')}`,
        actorId: updated.id,
        actorEmail: updated.email,
        actorRole: updated.role,
        action: 'auth.passwordReset',
        entity: 'User',
        entityId: updated.id,
        detail: `Password reset completed via email verification code`,
        createdAt: now,
      });

      const token = signUserSessionToken({
        id: updated.id,
        uid: updated.uid,
        email: updated.email,
        name: updated.name,
      });
      res.json({ ok: true, data: { token, email: updated.email } });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Could not reset password.' });
    }
  });

  const loadAllExportTables = async (): Promise<Record<string, Record<string, any>[]>> => {
    const [u, c, p, j, a, t, m, q, aud, el] = await Promise.all([
      db.select().from(users),
      db.select().from(companies),
      db.select().from(candidateProfiles),
      db.select().from(jobs),
      db.select().from(applications),
      db.select().from(threads),
      db.select().from(messages),
      db.select().from(supportQueries),
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)),
      db.select().from(emailLogs).orderBy(desc(emailLogs.createdAt)),
    ]);
    return {
      Users: u.map((r) => ({
        id: r.id,
        name: r.name,
        email: r.email,
        role: r.role,
        status: r.status,
        companyId: r.companyId || '',
        joinedAt: r.createdAt,
        leftAt: r.leftAt || '',
        lastSeenAt: r.lastSeenAt,
      })),
      Companies: c,
      CandidateProfiles: p.map((r) => ({
        id: r.id,
        userId: r.userId,
        fullName: r.fullName,
        email: r.email,
        mobile: r.mobile,
        city: r.city,
        headline: r.headline,
        totalExperience: r.totalExperience,
        currentCtc: r.currentCtc,
        expectedCtc: r.expectedCtc,
        noticePeriodDays: r.noticePeriodDays,
        servingNotice: r.servingNotice,
        lastWorkingDay: r.lastWorkingDay,
        isLaidOff: r.isLaidOff,
        previousMnc: r.previousMnc,
        trustScore: r.trustScore,
        skills: r.skills,
        availabilityConfirmedAt: r.availabilityConfirmedAt,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })),
      Jobs: j,
      Applications: a,
      Threads: t,
      Messages: m,
      Queries: q,
      EmailLogs: el,
      AuditLog: aud,
    };
  };

  app.get('/api/admin/mfa/status', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAppUserFromRequest(req);
      if (user.role !== 'admin') {
        res.status(403).json({ ok: false, error: 'Admin access required.' });
        return;
      }
      const row = await getSettingsRow();
      const cfg = getAdminMfaConfig(row);
      res.json({
        ok: true,
        data: {
          configured: cfg.configured,
          source: cfg.source,
          q1: cfg.q1,
          q2: cfg.q2,
        },
      });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Could not load MFA status.' });
    }
  });

  app.post('/api/admin/mfa/setup', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAppUserFromRequest(req);
      if (user.role !== 'admin') {
        res.status(403).json({ ok: false, error: 'Admin access required.' });
        return;
      }
      const row = await getSettingsRow();
      const current = getAdminMfaConfig(row);
      if (current.source === 'env') {
        res.status(409).json({
          ok: false,
          error:
            'MFA security questions are managed by environment variables (ADMIN_MFA_Q1/A1/Q2/A2).',
        });
        return;
      }

      if (current.configured) {
        const mfaToken = String(req.headers['x-admin-mfa-token'] || '');
        const verifiedByToken = verifyAdminMfaExportToken(mfaToken, user.email);
        const curA1 = String(req.body?.currentAnswer1 || '');
        const curA2 = String(req.body?.currentAnswer2 || '');
        const verifiedByAnswers =
          verifyMfaAnswer(curA1, current.a1Hash, current.envA1) &&
          verifyMfaAnswer(curA2, current.a2Hash, current.envA2);
        if (!verifiedByToken && !verifiedByAnswers) {
          res.status(403).json({
            ok: false,
            error: 'Verify your current two MFA security answers before changing them.',
          });
          return;
        }
      }

      const q1 = String(req.body?.q1 || '').trim().slice(0, 200);
      const a1 = normalizeMfaAnswer(req.body?.a1 || '');
      const q2 = String(req.body?.q2 || '').trim().slice(0, 200);
      const a2 = normalizeMfaAnswer(req.body?.a2 || '');

      if (q1.length < 8 || q2.length < 8) {
        res.status(400).json({ ok: false, error: 'Both security questions must be at least 8 characters.' });
        return;
      }
      if (!a1 || !a2) {
        res.status(400).json({ ok: false, error: 'Both security answers are required.' });
        return;
      }

      await db
        .update(settings)
        .set({
          adminMfaQ1: q1,
          adminMfaA1Hash: hashMfaAnswer(a1),
          adminMfaQ2: q2,
          adminMfaA2Hash: hashMfaAnswer(a2),
        })
        .where(eq(settings.id, 'global'));

      await db.insert(auditLogs).values({
        id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        actorId: user.id,
        actorEmail: user.email,
        actorRole: 'admin',
        action: 'admin.mfa.configured',
        entity: 'Settings',
        entityId: 'global',
        detail: current.configured
          ? 'Updated 2-question Admin export MFA security questions'
          : 'Configured 2-question Admin export MFA security questions',
        createdAt: new Date().toISOString(),
      });

      const mfaToken = signAdminMfaExportToken(user.email);
      res.json({
        ok: true,
        data: { configured: true, q1, q2, mfaToken },
      });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Could not save MFA questions.' });
    }
  });

  app.post('/api/admin/mfa/verify', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAppUserFromRequest(req);
      if (user.role !== 'admin') {
        res.status(403).json({ ok: false, error: 'Admin access required.' });
        return;
      }
      const key = `${user.email}:${req.ip || 'unknown'}`;
      if (isMfaRateLimited(key)) {
        res.status(429).json({
          ok: false,
          error: 'Too many incorrect MFA attempts. Please wait 15 minutes and try again.',
        });
        return;
      }

      const row = await getSettingsRow();
      const cfg = getAdminMfaConfig(row);
      if (!cfg.configured) {
        res.status(409).json({
          ok: false,
          error: 'Admin 2-question MFA is not set up yet. Configure both security questions first.',
        });
        return;
      }

      const answer1 = String(req.body?.answer1 || '');
      const answer2 = String(req.body?.answer2 || '');
      const ok1 = verifyMfaAnswer(answer1, cfg.a1Hash, cfg.envA1);
      const ok2 = verifyMfaAnswer(answer2, cfg.a2Hash, cfg.envA2);

      if (!ok1 || !ok2) {
        recordMfaFailure(key);
        await db.insert(auditLogs).values({
          id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          actorId: user.id,
          actorEmail: user.email,
          actorRole: 'admin',
          action: 'admin.mfa.failed',
          entity: 'Security',
          entityId: 'export_gate',
          detail: 'Failed 2-question MFA verification before data export',
          createdAt: new Date().toISOString(),
        });
        res.status(401).json({
          ok: false,
          error: 'One or both security answers are incorrect. Data export remains locked.',
        });
        return;
      }

      adminMfaAttempts.delete(key);
      const mfaToken = signAdminMfaExportToken(user.email);
      await db.insert(auditLogs).values({
        id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        actorId: user.id,
        actorEmail: user.email,
        actorRole: 'admin',
        action: 'admin.mfa.verified',
        entity: 'Security',
        entityId: 'export_gate',
        detail: 'Passed 2-question MFA verification to unlock secure exports (10 min)',
        createdAt: new Date().toISOString(),
      });
      res.json({ ok: true, data: { mfaToken, expiresInSeconds: 600 } });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'MFA verification failed.' });
    }
  });

  app.post('/api/admin/export/audit-xlsx', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAppUserFromRequest(req);
      if (user.role !== 'admin') {
        res.status(403).json({ ok: false, error: 'Admin access required.' });
        return;
      }
      const mfaToken = String(req.headers['x-admin-mfa-token'] || '');
      if (!verifyAdminMfaExportToken(mfaToken, user.email)) {
        res.status(403).json({
          ok: false,
          error: 'MFA verification required before downloading the Audit Log Excel file.',
        });
        return;
      }

      const fromDate = String(req.body?.fromDate || '').trim();
      const toDate = String(req.body?.toDate || '').trim();
      const dateFieldRaw = String(req.body?.dateField || 'all');
      const dateField = (
        ['all', 'activity', 'joined', 'left'].includes(dateFieldRaw) ? dateFieldRaw : 'all'
      ) as 'all' | 'activity' | 'joined' | 'left';

      const [audRows, uRows] = await Promise.all([
        db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)),
        db.select().from(users),
      ]);

      const buffer = buildAuditExcelBuffer({
        auditRows: audRows,
        userRows: uRows,
        fromDate,
        toDate,
        dateField,
      });

      await db.insert(auditLogs).values({
        id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        actorId: user.id,
        actorEmail: user.email,
        actorRole: 'admin',
        action: 'admin.export.audit_xlsx',
        entity: 'AuditLog',
        entityId: 'xlsx',
        detail: `Exported Audit Log Excel (${dateField}${fromDate || toDate ? `, ${fromDate || 'start'} to ${toDate || 'now'}` : ''})`,
        createdAt: new Date().toISOString(),
      });

      const stamp = new Date().toISOString().slice(0, 10);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="hireginie-audit-log-${stamp}.xlsx"`
      );
      res.send(buffer);
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Audit Excel export failed.' });
    }
  });

  app.post('/api/admin/export/raw-csv', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAppUserFromRequest(req);
      if (user.role !== 'admin') {
        res.status(403).json({ ok: false, error: 'Admin access required.' });
        return;
      }
      const mfaToken = String(req.headers['x-admin-mfa-token'] || '');
      if (!verifyAdminMfaExportToken(mfaToken, user.email)) {
        res.status(403).json({
          ok: false,
          error: 'MFA verification required before downloading raw CSV data.',
        });
        return;
      }

      const tableName = String(req.body?.tableName || 'Users').trim();
      const tables = await loadAllExportTables();
      const rows = tables[tableName];
      if (!rows) {
        res.status(400).json({ ok: false, error: `Unknown table: ${tableName}` });
        return;
      }

      const csv = buildTableCsv(rows);

      await db.insert(auditLogs).values({
        id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        actorId: user.id,
        actorEmail: user.email,
        actorRole: 'admin',
        action: 'admin.export.raw_csv',
        entity: tableName,
        entityId: 'csv',
        detail: `Exported ${tableName}.csv (${rows.length} rows) after MFA verification`,
        createdAt: new Date().toISOString(),
      });

      const stamp = new Date().toISOString().slice(0, 10);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="hireginie-${tableName.toLowerCase()}-${stamp}.csv"`
      );
      res.send(csv);
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'CSV export failed.' });
    }
  });

  app.post('/api/admin/export/all-xlsx', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAppUserFromRequest(req);
      if (user.role !== 'admin') {
        res.status(403).json({ ok: false, error: 'Admin access required.' });
        return;
      }
      const mfaToken = String(req.headers['x-admin-mfa-token'] || '');
      if (!verifyAdminMfaExportToken(mfaToken, user.email)) {
        res.status(403).json({
          ok: false,
          error: 'MFA verification required before downloading all platform data.',
        });
        return;
      }

      const tables = await loadAllExportTables();
      const buffer = buildAllDataExcelBuffer(tables);

      await db.insert(auditLogs).values({
        id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        actorId: user.id,
        actorEmail: user.email,
        actorRole: 'admin',
        action: 'admin.export.all_xlsx',
        entity: 'Database',
        entityId: 'all_xlsx',
        detail: 'Exported full platform workbook (.xlsx) after MFA verification',
        createdAt: new Date().toISOString(),
      });

      const stamp = new Date().toISOString().slice(0, 10);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="hireginie-all-data-${stamp}.xlsx"`
      );
      res.send(buffer);
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Full Excel export failed.' });
    }
  });

  app.get('/api/config/maps', (_req, res) => {
    const apiKey =
      process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
    res.json({ ok: true, data: { apiKey } });
  });

  app.post('/api/rpc', requireAuth, async (req: AuthRequest, res) => {
    try {
      const body =
        typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
      const action = String(body.action || '');
      const payload = body.payload || {};
      const user = await resolveAppUserFromRequest(req, {
        requestedRole:
          action === 'me.get' && payload.requestedRole ? payload.requestedRole : undefined,
        companyName:
          action === 'me.get' && payload.companyName ? payload.companyName : undefined,
      });
      const data = await handleRpcAction(user, action, payload);
      res.json({ ok: true, data });
    } catch (err: any) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
      res.status(status).json({
        ok: false,
        error: err?.message || 'Unexpected server error.',
      });
    }
  });

  app.get('/api/github/:username', requireAuth, async (req: AuthRequest, res) => {
    try {
      await resolveAppUserFromRequest(req);

      const username = String(req.params.username || '').trim();
      const validGithubUser = /^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/;
      if (!validGithubUser.test(username)) {
        res.status(400).json({ ok: false, error: 'Enter a valid GitHub username.' });
        return;
      }

      const ghRes = await fetch(
        `https://api.github.com/users/${encodeURIComponent(username)}/repos?sort=updated&per_page=12`,
        {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'Hireginie-Job-Board',
          },
        }
      );

      if (!ghRes.ok) {
        res.status(ghRes.status === 404 ? 404 : 502).json({
          ok: false,
          error:
            ghRes.status === 404
              ? `GitHub user "${username}" was not found.`
              : 'GitHub API temporarily unavailable.',
        });
        return;
      }

      const repos = (await ghRes.json()) as any[];
      const formatted = repos
        .filter((r) => !r.fork)
        .slice(0, 10)
        .map((r) => ({
          id: `gh_${r.id}`,
          title: String(r.name || ''),
          description: String(r.description || 'Public GitHub repository'),
          techStack: [r.language, ...(Array.isArray(r.topics) ? r.topics : [])]
            .filter(Boolean)
            .slice(0, 6),
          url: String(r.html_url || ''),
          stars: Number(r.stargazers_count || 0),
          period: r.pushed_at ? String(r.pushed_at).slice(0, 4) : '',
          source: 'github' as const,
        }));

      const languages = Array.from(
        new Set(repos.map((r) => r.language).filter((l): l is string => Boolean(l)))
      );

      res.json({ ok: true, data: { username, repos: formatted, languages } });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'GitHub import failed.' });
    }
  });

  app.post('/api/ai/parse-resume', requireAuth, async (req: AuthRequest, res) => {
    try {
      await resolveAppUserFromRequest(req);
      const globalSettings = await getSettingsRow();
      if (!globalSettings.assistantEnabled) {
        res.status(403).json({ ok: false, error: 'AI features are disabled by administrator.' });
        return;
      }
      const { rawText, fileBase64, mimeType } = req.body || {};
      const result = await parseDocumentWithGemini({
        sourceLabel: 'resume',
        rawText,
        fileBase64,
        mimeType,
      });
      res.json({ ok: true, data: result });
    } catch (err: any) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 502;
      res.status(status).json({
        ok: false,
        error: err?.message || 'Resume parsing failed. You can continue filling fields manually.',
      });
    }
  });

  app.post('/api/ai/parse-linkedin', requireAuth, async (req: AuthRequest, res) => {
    try {
      await resolveAppUserFromRequest(req);
      const { rawText, fileBase64, mimeType } = req.body || {};
      const result = await parseDocumentWithGemini({
        sourceLabel: 'linkedin',
        rawText,
        fileBase64,
        mimeType,
      });
      res.json({ ok: true, data: result });
    } catch (err: any) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 502;
      res.status(status).json({
        ok: false,
        error: err?.message || 'LinkedIn export parsing failed.',
      });
    }
  });

  app.post('/api/ai/generate-job-description', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAppUserFromRequest(req);
      if (user.role !== 'recruiter' && user.role !== 'admin') {
        res.status(403).json({ ok: false, error: 'Recruiter access required.' });
        return;
      }
      const description = await generateJobDescriptionWithGemini(req.body || {});
      res.json({ ok: true, data: { description } });
    } catch (err: any) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 502;
      res.status(status).json({
        ok: false,
        error: err?.message || 'Could not generate job description.',
      });
    }
  });

  app.post('/api/ai/suggest-questions', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAppUserFromRequest(req);
      if (user.role !== 'recruiter' && user.role !== 'admin') {
        res.status(403).json({ ok: false, error: 'Recruiter access required.' });
        return;
      }
      const questions = await suggestScreeningQuestionsWithGemini(req.body || {});
      res.json({ ok: true, data: { questions } });
    } catch (err: any) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 502;
      res.status(status).json({
        ok: false,
        error: err?.message || 'Could not suggest screening questions.',
      });
    }
  });

  app.post('/api/ai/parse-jd', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAppUserFromRequest(req);
      if (user.role !== 'recruiter' && user.role !== 'admin') {
        res.status(403).json({ ok: false, error: 'Recruiter access required.' });
        return;
      }
      const globalSettings = await getSettingsRow();
      if (!globalSettings.assistantEnabled) {
        res.status(403).json({ ok: false, error: 'AI features are disabled by administrator.' });
        return;
      }

      const { rawText, fileBase64, mimeType, audioBase64, audioMimeType } = req.body || {};
      let transcript = '';
      let effectiveText = typeof rawText === 'string' ? rawText : '';

      if (audioBase64 && typeof audioBase64 === 'string') {
        transcript = await transcribeAudioWithGemini(audioBase64, audioMimeType || 'audio/webm');
        effectiveText = [effectiveText, transcript].filter(Boolean).join('\n');
      }

      const parsed = await parseJobDescriptionWithGemini({
        rawText: effectiveText,
        fileBase64,
        mimeType,
      });

      res.json({ ok: true, data: { parsed, transcript } });
    } catch (err: any) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 502;
      res.status(status).json({
        ok: false,
        error: err?.message || 'Could not parse job description.',
      });
    }
  });

  app.post('/api/ai/auto-jdl', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAppUserFromRequest(req);
      if (user.role !== 'recruiter' && user.role !== 'admin') {
        res.status(403).json({ ok: false, error: 'Recruiter access required.' });
        return;
      }
      const globalSettings = await getSettingsRow();
      if (!globalSettings.assistantEnabled) {
        res.status(403).json({ ok: false, error: 'AI features are disabled by administrator.' });
        return;
      }

      const {
        rawText,
        fileBase64,
        mimeType,
        audioBase64,
        audioMimeType,
        defaultCompanyName,
        defaultIndustry,
      } = req.body || {};

      let transcript = '';
      let effectiveText = typeof rawText === 'string' ? rawText : '';

      if (audioBase64 && typeof audioBase64 === 'string') {
        transcript = await transcribeAudioWithGemini(
          audioBase64,
          typeof audioMimeType === 'string' ? audioMimeType : 'audio/webm',
          'Transcribe spoken hiring requirements accurately in English.'
        );
        effectiveText = [effectiveText, transcript].filter(Boolean).join('\n');
      }

      const jdl = await generateCompleteJdlWithGemini({
        rawText: effectiveText,
        fileBase64: typeof fileBase64 === 'string' ? fileBase64 : undefined,
        mimeType: typeof mimeType === 'string' ? mimeType : undefined,
        defaultCompanyName: typeof defaultCompanyName === 'string' ? defaultCompanyName : undefined,
        defaultIndustry: typeof defaultIndustry === 'string' ? defaultIndustry : undefined,
      });

      res.json({ ok: true, data: { jdl, transcript } });
    } catch (err: any) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 502;
      res.status(status).json({
        ok: false,
        error: err?.message || 'Could not generate JDL.',
      });
    }
  });

  app.post('/api/ai/transcribe', requireAuth, async (req: AuthRequest, res) => {
    try {
      await resolveAppUserFromRequest(req);
      const globalSettings = await getSettingsRow();
      if (!globalSettings.assistantEnabled) {
        res.status(403).json({ ok: false, error: 'AI features are disabled by administrator.' });
        return;
      }
      const { audioBase64, mimeType, contextHint } = req.body || {};
      if (!audioBase64 || typeof audioBase64 !== 'string') {
        res.status(400).json({ ok: false, error: 'Audio recording data is required.' });
        return;
      }
      const transcript = await transcribeAudioWithGemini(
        audioBase64,
        typeof mimeType === 'string' ? mimeType : 'audio/webm',
        typeof contextHint === 'string' ? contextHint : undefined
      );
      res.json({ ok: true, data: { transcript } });
    } catch (err: any) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 502;
      res.status(status).json({
        ok: false,
        error: err?.message || 'Audio transcription failed.',
      });
    }
  });

  app.post('/api/ai/maps-grounding', requireAuth, async (req: AuthRequest, res) => {
    try {
      await resolveAppUserFromRequest(req);
      const globalSettings = await getSettingsRow();
      if (!globalSettings.assistantEnabled) {
        res.status(403).json({ ok: false, error: 'AI features are disabled by administrator.' });
        return;
      }
      const { lat, lng, query, locationLabel, jobTitle } = req.body || {};
      if (typeof lat !== 'number' || typeof lng !== 'number' || !String(query || '').trim()) {
        res.status(400).json({ ok: false, error: 'Coordinates and query are required.' });
        return;
      }
      const result = await exploreLocationWithMapsGrounding({
        lat,
        lng,
        query: String(query).slice(0, 500),
        locationLabel: locationLabel ? String(locationLabel).slice(0, 120) : undefined,
        jobTitle: jobTitle ? String(jobTitle).slice(0, 140) : undefined,
      });
      res.json({ ok: true, data: result });
    } catch (err: any) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 502;
      res.status(status).json({
        ok: false,
        error: err?.message || 'Could not retrieve Maps location insights.',
      });
    }
  });

  app.post('/api/ai/reverse-geocode', requireAuth, async (req: AuthRequest, res) => {
    try {
      await resolveAppUserFromRequest(req);
      const { lat, lng } = req.body || {};
      if (typeof lat !== 'number' || typeof lng !== 'number') {
        res.status(400).json({ ok: false, error: 'Coordinates are required.' });
        return;
      }
      const result = await reverseGeocodeCityWithGemini({ lat, lng });
      res.json({ ok: true, data: result });
    } catch (err: any) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 502;
      res.status(status).json({
        ok: false,
        error: err?.message || 'Could not resolve city name for coordinates.',
      });
    }
  });

  app.post('/api/ai/assistant', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAppUserFromRequest(req);
      const globalSettings = await getSettingsRow();
      if (!globalSettings.assistantEnabled) {
        res.status(403).json({ ok: false, error: 'AI Assistant is currently disabled.' });
        return;
      }

      const contextSummary = await buildScopedContextSummary(user);
      const { prompt, history, mode } = req.body || {};
      const validMode =
        mode === 'fast' || mode === 'deep' || mode === 'balanced' ? mode : 'balanced';

      const result = await runScopedAssistantWithGemini({
        role: user.role,
        userName: user.name,
        contextSummary,
        prompt: String(prompt || '').slice(0, 2000),
        history: Array.isArray(history) ? history : [],
        mode: validMode,
      });
      res.json({ ok: true, data: result });
    } catch (err: any) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 502;
      res.status(status).json({
        ok: false,
        error: err?.message || 'AI Assistant could not respond right now.',
      });
    }
  });

  app.get('/api/sheets/status', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAppUserFromRequest(req);
      if (user.role !== 'recruiter' && user.role !== 'admin') {
        res.status(403).json({ ok: false, error: 'Only recruiters or admins can view backend sheet links.' });
        return;
      }
      const connection = await getSavedSheetConnection();
      res.json({ ok: true, data: { connection } });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Failed to read sheet status.' });
    }
  });

  function extractGoogleSheetsToken(req: AuthRequest): string {
    const rawHeader = String(req.headers['x-google-access-token'] || '');
    const fromHeader = rawHeader.replace(/^Bearer\s+/i, '').trim();
    if (fromHeader && fromHeader !== 'null' && fromHeader !== 'undefined') {
      return fromHeader;
    }
    const rawBody =
      req.body && typeof req.body === 'object' && typeof req.body.googleAccessToken === 'string'
        ? req.body.googleAccessToken
        : '';
    const fromBody = rawBody.replace(/^Bearer\s+/i, '').trim();
    return fromBody && fromBody !== 'null' && fromBody !== 'undefined' ? fromBody : '';
  }

  app.post('/api/sheets/connect', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAppUserFromRequest(req);
      if (user.role !== 'recruiter' && user.role !== 'admin') {
        res.status(403).json({ ok: false, error: 'Only recruiters or admins can connect Google Sheets.' });
        return;
      }
      const googleToken = extractGoogleSheetsToken(req);
      if (!googleToken) {
        res.status(401).json({ ok: false, error: 'Connect Google Sheets permission first.' });
        return;
      }
      const { spreadsheetIdOrUrl, title } = req.body || {};
      const result = await connectOrCreateSheet(user, googleToken, {
        spreadsheetIdOrUrl: typeof spreadsheetIdOrUrl === 'string' ? spreadsheetIdOrUrl : undefined,
        title: typeof title === 'string' ? title : undefined,
      });
      res.json({ ok: true, data: result });
    } catch (err: any) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
      res.status(status).json({ ok: false, error: err?.message || 'Could not connect Google Sheet.' });
    }
  });

  app.post('/api/sheets/sync-push', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAppUserFromRequest(req);
      if (user.role !== 'recruiter' && user.role !== 'admin') {
        res.status(403).json({ ok: false, error: 'Only recruiters or admins can sync to Google Sheets.' });
        return;
      }
      const googleToken = extractGoogleSheetsToken(req);
      if (!googleToken) {
        res.status(401).json({ ok: false, error: 'Connect Google Sheets permission first.' });
        return;
      }
      const { spreadsheetId } = req.body || {};
      const data = await pushDatabaseToSheet(
        user,
        googleToken,
        typeof spreadsheetId === 'string' ? spreadsheetId : undefined
      );
      res.json({ ok: true, data });
    } catch (err: any) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
      res.status(status).json({ ok: false, error: err?.message || 'Failed to sync data to Google Sheet.' });
    }
  });

  const handlePreviewSheet = async (req: AuthRequest, res: express.Response) => {
    try {
      const user = await resolveAppUserFromRequest(req);
      if (user.role !== 'recruiter' && user.role !== 'admin') {
        res.status(403).json({ ok: false, error: 'Only recruiters or admins can preview backend Google Sheet.' });
        return;
      }
      const googleToken = extractGoogleSheetsToken(req);
      if (!googleToken) {
        res.status(401).json({ ok: false, error: 'Connect Google Sheets permission first.' });
        return;
      }
      const spreadsheetId =
        typeof req.query.spreadsheetId === 'string'
          ? req.query.spreadsheetId
          : typeof req.body?.spreadsheetId === 'string'
          ? req.body.spreadsheetId
          : undefined;
      const data = await previewSheetData(googleToken, spreadsheetId);
      res.json({ ok: true, data });
    } catch (err: any) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
      res.status(status).json({ ok: false, error: err?.message || 'Could not load Google Sheet preview.' });
    }
  };

  app.get('/api/sheets/preview', requireAuth, handlePreviewSheet);
  app.post('/api/sheets/preview', requireAuth, handlePreviewSheet);

  app.post('/api/sheets/sync-pull', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAppUserFromRequest(req);
      if (user.role !== 'recruiter' && user.role !== 'admin') {
        res.status(403).json({ ok: false, error: 'Only recruiters or admins can import updates from Google Sheets.' });
        return;
      }
      const googleToken = extractGoogleSheetsToken(req);
      if (!googleToken) {
        res.status(401).json({ ok: false, error: 'Connect Google Sheets permission first.' });
        return;
      }
      const { spreadsheetId } = req.body || {};
      const data = await pullSheetUpdatesToDb(
        user,
        googleToken,
        typeof spreadsheetId === 'string' ? spreadsheetId : undefined
      );
      res.json({ ok: true, data });
    } catch (err: any) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
      res.status(status).json({ ok: false, error: err?.message || 'Failed to import updates from Google Sheet.' });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexPath = path.join(distDir, 'index.html');
    const cachedHtml = fs.existsSync(indexPath) ? fs.readFileSync(indexPath, 'utf8') : '';

    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '7d',
      })
    );

    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ ok: false, error: 'API endpoint not found.' });
        return;
      }
      const baseUrl = resolvePublicBaseUrl(req);
      if (cachedHtml) {
        res.setHeader('Cache-Control', 'no-cache');
        res.type('text/html; charset=utf-8');
        res.send(cachedHtml.replaceAll('https://hireginie.ai', baseUrl));
        return;
      }
      res.sendFile(indexPath);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', async (req, socket, head) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (url.pathname !== '/ws/live') {
        socket.destroy();
        return;
      }
      const token = url.searchParams.get('token') || '';
      if (!token) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      const adminSession = verifyAdminSessionToken(token);
      const userSession = adminSession ? null : verifyUserSessionToken(token);
      const decoded = adminSession
        ? adminSession
        : userSession
        ? userSession
        : await adminAuth.verifyIdToken(token);
      const user = await getOrCreateUser({
        uid: decoded.uid,
        email: decoded.email || `${decoded.uid}@hireginie.local`,
        name: decoded.name,
        avatarUrl: 'picture' in decoded ? decoded.picture : undefined,
      });

      wss.handleUpgrade(req, socket, head, (clientWs) => {
        wss.emit('connection', clientWs, req, user);
      });
    } catch {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
    }
  });

  wss.on('connection', async (clientWs: WebSocket, _req: http.IncomingMessage, user: User) => {
    let closed = false;
    let sessionRef: Awaited<ReturnType<ReturnType<typeof getGeminiClient>['live']['connect']>> | null =
      null;

    try {
      const globalSettings = await getSettingsRow();
      if (!globalSettings.assistantEnabled) {
        clientWs.send(
          JSON.stringify({ type: 'error', error: 'AI Assistant is currently disabled.' })
        );
        clientWs.close();
        return;
      }

      const contextSummary = await buildScopedContextSummary(user);
      const ai = getGeminiClient();

      const sessionPromise = ai.live.connect({
        model: LIVE_MODEL,
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Zephyr' },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction: `You are Hireginie Job Board's live voice career and recruiting coach assisting ${user.name} (${user.role}).
Be warm, concise, and practical. Answer strictly using the authorized workspace context below and general hiring/interview advice.
Context:
${contextSummary}`,
        },
        callbacks: {
          onopen: () => {
            if (!closed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'ready' }));
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (closed || clientWs.readyState !== WebSocket.OPEN) return;
            const sc = message.serverContent;
            if (!sc) return;

            if (sc.interrupted) {
              clientWs.send(JSON.stringify({ type: 'interrupted' }));
            }
            if (sc.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({ type: 'input_transcript', text: sc.inputTranscription.text })
              );
            }
            if (sc.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({ type: 'output_transcript', text: sc.outputTranscription.text })
              );
            }
            for (const part of sc.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(
                  JSON.stringify({
                    type: 'audio',
                    data: part.inlineData.data,
                    mimeType: part.inlineData.mimeType || 'audio/pcm;rate=24000',
                  })
                );
              }
            }
            if (sc.turnComplete) {
              clientWs.send(JSON.stringify({ type: 'turn_complete' }));
            }
          },
          onerror: (err: any) => {
            console.error('Gemini Live session error:', err);
            if (!closed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(
                JSON.stringify({
                  type: 'error',
                  error: err?.message || 'Live voice session encountered an error.',
                })
              );
            }
          },
          onclose: () => {
            if (!closed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'closed' }));
              clientWs.close();
            }
          },
        },
      });

      sessionRef = await sessionPromise;

      clientWs.on('message', (raw) => {
        if (closed || !sessionRef) return;
        try {
          const parsed = JSON.parse(raw.toString());
          if (parsed.type === 'audio' && typeof parsed.data === 'string') {
            sessionPromise.then((sess) => {
              if (!closed) {
                sess.sendRealtimeInput({
                  audio: { data: parsed.data, mimeType: 'audio/pcm;rate=16000' },
                });
              }
            });
          } else if (parsed.type === 'text' && typeof parsed.text === 'string') {
            sessionPromise.then((sess) => {
              if (!closed) {
                sess.sendRealtimeInput({ text: parsed.text.slice(0, 1200) });
              }
            });
          }
        } catch {
          // Ignore malformed frame
        }
      });
    } catch (err: any) {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(
          JSON.stringify({
            type: 'error',
            error: err?.message || 'Unable to start live voice session.',
          })
        );
        clientWs.close();
      }
    }

    const cleanup = () => {
      if (closed) return;
      closed = true;
      try {
        sessionRef?.close();
      } catch {
        // Ignore close errors
      }
    };

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);
  });

  const port = Number(process.env.PORT) || 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    const mode = process.env.NODE_ENV || 'development';
    const hasGemini = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
    const hasMaps = Boolean(
      (process.env.VITE_GOOGLE_MAPS_API_KEY && process.env.VITE_GOOGLE_MAPS_API_KEY !== 'MY_GOOGLE_MAPS_API_KEY') ||
        (process.env.GOOGLE_MAPS_API_KEY && process.env.GOOGLE_MAPS_API_KEY !== 'MY_GOOGLE_MAPS_API_KEY')
    );
    const hasSheetId = Boolean(process.env.GOOGLE_SHEET_ID);
    const hasSmtp = Boolean(process.env.SMTP_HOST || process.env.SMTP_URL);
    console.log(`Hireginie AI server listening on http://localhost:${port} (${mode})`);
    const dbMode = isExternalPostgresConfigured() ? 'postgres' : 'pglite';
    console.log(
      `[Config] DB=${dbMode} | Gemini=${hasGemini ? 'on' : 'off'} | Maps=${hasMaps ? 'on' : 'off'} | SheetID=${hasSheetId ? 'set' : 'via-UI'} | SMTP=${hasSmtp ? 'on' : 'off'}`
    );

    // Warm up and self-heal DB immediately on boot
    ensureSeeded().catch((err) =>
      console.error('[Hireginie DB] Startup initialization warning:', err)
    );

    // Run weekly availability reminder sweep shortly after boot and every 6 hours
    setTimeout(() => {
      runWeeklyAvailabilityReminderSweep('weekly_auto')
        .then((res) => {
          if (res.sentCount > 0) {
            console.log(
              `[Hireginie Mailer] Dispatched ${res.sentCount} weekly Notice Period / LWD reminder email(s).`
            );
          }
        })
        .catch((err) => console.error('[Hireginie Mailer] Startup sweep error:', err));
    }, 12_000);

    setInterval(() => {
      runWeeklyAvailabilityReminderSweep('weekly_auto').catch((err) =>
        console.error('[Hireginie Mailer] Recurring sweep error:', err)
      );
    }, 6 * 60 * 60 * 1000);
  });
}

bootstrap().catch((err) => {
  console.error('[Hireginie Server] Fatal startup error:', err);
  process.exit(1);
});
