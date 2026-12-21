import { eq } from 'drizzle-orm';
import crypto from 'node:crypto';
import { db } from './index.ts';
import { ensureSeeded } from './seed.ts';
import {
  candidateProfiles,
  companies,
  credits,
  settings,
  users,
} from './schema.ts';
import type { User, UserRole } from '../types.ts';

function genId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function rowToUser(row: typeof users.$inferSelect): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role as UserRole,
    status: row.status as User['status'],
    avatarUrl: row.avatarUrl ?? undefined,
    companyId: row.companyId ?? undefined,
    createdAt: row.createdAt,
    leftAt: row.leftAt || undefined,
    lastSeenAt: row.lastSeenAt,
  };
}

export async function getOrCreateUser(params: {
  uid: string;
  email: string;
  name?: string;
  avatarUrl?: string;
  requestedRole?: UserRole;
  companyName?: string;
}): Promise<User> {
  await ensureSeeded();
  try {
    const cleanEmail = params.email.trim().toLowerCase();
    const now = new Date().toISOString();

    const [globalSettings] = await db
      .select()
      .from(settings)
      .where(eq(settings.id, 'global'))
      .limit(1);

    const adminList = (globalSettings?.adminEmails || 'amreen.fatima@hireginie.com')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    const isAdminEmail = adminList.includes(cleanEmail);

    // 1. Check existing by Firebase uid first
    const byUid = await db
      .select()
      .from(users)
      .where(eq(users.uid, params.uid))
      .limit(1);

    if (byUid.length > 0) {
      const existing = byUid[0];
      const nextRole: UserRole = isAdminEmail ? 'admin' : (existing.role as UserRole);
      const [updated] = await db
        .update(users)
        .set({
          email: cleanEmail,
          name: existing.name || params.name || cleanEmail.split('@')[0],
          avatarUrl: params.avatarUrl || existing.avatarUrl,
          role: nextRole,
          lastSeenAt: now,
        })
        .where(eq(users.uid, params.uid))
        .returning();
      return rowToUser(updated);
    }

    // 2. Check if a seeded user matches this email (e.g. amreen.fatima@hireginie.com)
    const byEmail = await db
      .select()
      .from(users)
      .where(eq(users.email, cleanEmail))
      .limit(1);

    if (byEmail.length > 0) {
      const existing = byEmail[0];
      const nextRole: UserRole = isAdminEmail ? 'admin' : (existing.role as UserRole);
      const [linked] = await db
        .update(users)
        .set({
          uid: params.uid,
          avatarUrl: params.avatarUrl || existing.avatarUrl,
          role: nextRole,
          lastSeenAt: now,
        })
        .where(eq(users.id, existing.id))
        .returning();
      return rowToUser(linked);
    }

    // 3. Create brand new user safely via onConflictDoUpdate on users.uid
    const initialRole: UserRole = isAdminEmail
      ? 'admin'
      : params.requestedRole === 'recruiter'
      ? 'recruiter'
      : 'candidate';

    const displayName =
      (params.name || '').trim() || cleanEmail.split('@')[0] || 'Hireginie AI User';
    let companyId: string | null = null;
    if (initialRole === 'recruiter' || initialRole === 'admin') {
      if (globalSettings?.demoMode) {
        companyId = 'comp_kestrel';
      } else {
        companyId = genId('comp');
        await db
          .insert(companies)
          .values({
            id: companyId,
            name: (params.companyName || `${displayName}'s Team`).trim(),
            industry: 'Technology',
            size: '10–50 employees',
            website: '',
            headquarters: 'Bengaluru',
            description: '',
            verified: false,
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoNothing();
      }
    }

    const [inserted] = await db
      .insert(users)
      .values({
        id: params.uid,
        uid: params.uid,
        email: cleanEmail,
        name: displayName,
        role: initialRole,
        status: initialRole === 'candidate' ? 'onboarding' : 'active',
        avatarUrl: params.avatarUrl ?? null,
        companyId,
        createdAt: now,
        lastSeenAt: now,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: cleanEmail,
          lastSeenAt: now,
        },
      })
      .returning();

    if (initialRole === 'candidate') {
      await db
        .insert(candidateProfiles)
        .values({
          id: genId('prof'),
          userId: inserted.id,
          fullName: displayName,
          email: cleanEmail,
          mobile: '',
          city: '',
          headline: '',
          summary: '',
          totalExperience: 0,
          currentCtc: 0,
          expectedCtc: 0,
          noticePeriodDays: 0,
          servingNotice: false,
          lastWorkingDay: '',
          isLaidOff: true,
          previousMnc: '',
          availabilityConfirmedAt: now,
          lastReminderSentAt: '',
          severanceDocStatus: 'unverified',
          severanceDocName: '',
          severanceDocDataUrl: '',
          severanceDocSource: '',
          severanceVerifiedAt: '',
          trustScore: 35,
          preferredModes: ['Hybrid'],
          preferredCities: ['Bengaluru'],
          relocate: false,
          skills: [],
          experience: [],
          education: [],
          projects: [],
          links: [],
          githubUsername: '',
          linkedinUrl: '',
          autofillSources: {},
          onboardingStep: 1,
          skippedSteps: [],
          completeness: 20,
          visibility: 'public',
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing();
    }

    if (initialRole === 'recruiter' || initialRole === 'admin') {
      await db
        .insert(credits)
        .values({
          userId: inserted.id,
          balance: globalSettings?.premiumCreditsDefault ?? 5,
          updatedAt: now,
        })
        .onConflictDoNothing();
    }

    return rowToUser(inserted);
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Failed to synchronize authenticated user.', { cause: error });
  }
}
