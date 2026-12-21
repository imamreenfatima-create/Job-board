import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { desc, eq } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import {
  applications,
  auditLogs,
  candidateProfiles,
  interviews,
  jobs,
  threads,
  users,
} from '../src/db/schema.ts';
import type { User } from '../src/types.ts';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const SHEET_CONFIG_FILE = path.resolve(process.cwd(), '.hirexo-sheet.json');
const REQUIRED_TABS = [
  'Jobs',
  'Candidates',
  'Applications',
  'Interviews',
  'Feedback',
  'Messages',
] as const;

export interface SheetConnectionInfo {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  lastSyncedAt: string;
  linkedByEmail?: string;
}

export function extractSpreadsheetId(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch?.[1]) return urlMatch[1];
  const idOnly = trimmed.match(/^[a-zA-Z0-9-_]{15,}$/);
  return idOnly ? trimmed : '';
}

async function sheetsFetch<T = any>(
  accessToken: string,
  url: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  const json = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) {
    const msg =
      json?.error?.message ||
      (res.status === 401 || res.status === 403
        ? 'Google Sheets permission expired or missing. Please reconnect Google Sheets.'
        : `Google Sheets API error (${res.status})`);
    throw Object.assign(new Error(msg), { statusCode: res.status === 401 ? 401 : 502 });
  }
  return json as T;
}

function readLocalSheetConfig(): SheetConnectionInfo | null {
  try {
    if (fs.existsSync(SHEET_CONFIG_FILE)) {
      const raw = fs.readFileSync(SHEET_CONFIG_FILE, 'utf8');
      const parsed = JSON.parse(raw) as SheetConnectionInfo;
      if (parsed?.spreadsheetId) return parsed;
    }
  } catch {
    // Ignore local config read errors
  }

  const envId = extractSpreadsheetId(process.env.GOOGLE_SHEET_ID || '');
  if (envId) {
    return {
      spreadsheetId: envId,
      spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${envId}/edit`,
      title: 'Hireginie AI Backend Database',
      lastSyncedAt: new Date().toISOString(),
    };
  }
  return null;
}

function writeLocalSheetConfig(info: SheetConnectionInfo): void {
  try {
    fs.writeFileSync(SHEET_CONFIG_FILE, JSON.stringify(info, null, 2), 'utf8');
  } catch {
    // Ignore read-only filesystem errors cleanly
  }
}

export async function getSavedSheetConnection(): Promise<SheetConnectionInfo | null> {
  try {
    const rows = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.entity, 'google_sheet_link'))
      .orderBy(desc(auditLogs.createdAt))
      .limit(1);

    const row = rows[0];
    if (row) {
      const parsed = JSON.parse(row.detail) as SheetConnectionInfo;
      if (parsed?.spreadsheetId) {
        return parsed;
      }
    }
  } catch {
    // Fall back to local sheet config
  }
  return readLocalSheetConfig();
}

async function saveSheetConnection(user: User, info: SheetConnectionInfo): Promise<void> {
  writeLocalSheetConfig(info);
  try {
    await db.insert(auditLogs).values({
      id: `aud_${crypto.randomBytes(6).toString('hex')}`,
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'google_sheets.connect',
      entity: 'google_sheet_link',
      entityId: info.spreadsheetId,
      detail: JSON.stringify(info),
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('[Hireginie Sheets] Audit log write skipped during saveSheetConnection:', err);
  }
}

async function ensureRequiredTabs(
  accessToken: string,
  spreadsheetId: string
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; title: string; tabs: string[] }> {
  const meta = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
    sheets?: { properties?: { title?: string } }[];
  }>(
    accessToken,
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`
  );

  const existingTabs = new Set(
    (meta.sheets || []).map((s) => s.properties?.title || '').filter(Boolean)
  );

  const missingTabs = REQUIRED_TABS.filter((tab) => !existingTabs.has(tab));
  if (missingTabs.length > 0) {
    await sheetsFetch(
      accessToken,
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missingTabs.map((title) => ({
            addSheet: { properties: { title } },
          })),
        }),
      }
    );
  }

  return {
    spreadsheetId: meta.spreadsheetId,
    spreadsheetUrl:
      meta.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${meta.spreadsheetId}/edit`,
    title: meta.properties?.title || 'Hireginie AI Backend Database',
    tabs: [...Array.from(existingTabs), ...missingTabs],
  };
}

export async function connectOrCreateSheet(
  user: User,
  accessToken: string,
  opts: { spreadsheetIdOrUrl?: string; title?: string }
): Promise<SheetConnectionInfo & { tabs: string[] }> {
  const rawInput = opts.spreadsheetIdOrUrl?.trim() || '';

  let result: { spreadsheetId: string; spreadsheetUrl: string; title: string; tabs: string[] };

  if (rawInput) {
    const id = extractSpreadsheetId(rawInput);
    if (!id) {
      throw Object.assign(
        new Error('Enter a valid Google Sheet URL or Spreadsheet ID.'),
        { statusCode: 400 }
      );
    }
    result = await ensureRequiredTabs(accessToken, id);
  } else {
    const created = await sheetsFetch<{
      spreadsheetId: string;
      spreadsheetUrl: string;
      properties?: { title?: string };
      sheets?: { properties?: { title?: string } }[];
    }>(accessToken, SHEETS_API_BASE, {
      method: 'POST',
      body: JSON.stringify({
        properties: {
          title: opts.title?.trim() || 'Hireginie AI Backend Database',
        },
        sheets: REQUIRED_TABS.map((title) => ({
          properties: { title },
        })),
      }),
    });
    result = {
      spreadsheetId: created.spreadsheetId,
      spreadsheetUrl:
        created.spreadsheetUrl ||
        `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
      title: created.properties?.title || 'Hireginie AI Backend Database',
      tabs: (created.sheets || []).map((s) => s.properties?.title || '').filter(Boolean),
    };
  }

  const info: SheetConnectionInfo = {
    spreadsheetId: result.spreadsheetId,
    spreadsheetUrl: result.spreadsheetUrl,
    title: result.title,
    lastSyncedAt: new Date().toISOString(),
    linkedByEmail: user.email,
  };
  await saveSheetConnection(user, info);
  return { ...info, tabs: result.tabs };
}

export async function pushDatabaseToSheet(
  user: User,
  accessToken: string,
  spreadsheetIdOverride?: string
): Promise<{
  connection: SheetConnectionInfo;
  counts: Record<(typeof REQUIRED_TABS)[number], number>;
}> {
  const saved = await getSavedSheetConnection();
  const spreadsheetId = spreadsheetIdOverride || saved?.spreadsheetId;
  if (!spreadsheetId) {
    throw Object.assign(
      new Error('No Google Sheet is connected yet. Create or link a Google Sheet first.'),
      { statusCode: 400 }
    );
  }

  const meta = await ensureRequiredTabs(accessToken, spreadsheetId);

  const [allJobs, allProfiles, allApps, allInterviews, allThreads, allUsers] = await Promise.all([
    db.select().from(jobs),
    db.select().from(candidateProfiles),
    db.select().from(applications),
    db.select().from(interviews),
    db.select().from(threads),
    db.select().from(users),
  ]);

  const userMap = new Map(allUsers.map((u) => [u.id, u]));
  const jobMap = new Map(allJobs.map((j) => [j.id, j]));
  const profileMap = new Map(allProfiles.map((p) => [p.userId, p]));

  const jobsRows: (string | number)[][] = [
    [
      'Job ID',
      'Title',
      'Company',
      'Status',
      'Work Mode',
      'Locations',
      'Openings',
      'Exp Range (Yrs)',
      'Salary (LPA)',
      'Skills',
      'Updated At',
    ],
    ...allJobs.map((j) => [
      j.id,
      j.title,
      j.companyName,
      j.status,
      j.workMode,
      (j.locations || []).join(', '),
      j.openings,
      `${j.minExp}-${j.maxExp}`,
      `${j.minSalary}-${j.maxSalary}`,
      (j.skills || []).join(', '),
      j.updatedAt,
    ]),
  ];

  const candidateRows: (string | number)[][] = [
    [
      'User ID',
      'Full Name',
      'Email',
      'Mobile',
      'City',
      'Headline',
      'Experience (Yrs)',
      'Expected CTC (LPA)',
      'Notice (Days)',
      'Laid Off (Yes/No)',
      'Previous MNC',
      'Last Working Day',
      'Availability Confirmed At',
      'Skills',
      'Completeness (%)',
    ],
    ...allProfiles.map((p) => [
      p.userId,
      p.fullName,
      p.email,
      p.mobile,
      p.city,
      p.headline,
      p.totalExperience,
      p.expectedCtc,
      p.noticePeriodDays,
      p.isLaidOff ? 'Yes' : 'No',
      p.previousMnc || '',
      p.lastWorkingDay || '',
      p.availabilityConfirmedAt || '',
      (p.skills || []).join(', '),
      p.completeness,
    ]),
  ];

  const appRows: (string | number)[][] = [
    [
      'Application ID',
      'Job ID',
      'Job Title',
      'Candidate Name',
      'Candidate Email',
      'Stage',
      'Tags',
      'Recruiter Notes',
      'Applied At',
      'Updated At',
    ],
    ...allApps.map((a) => {
      const candProfile = profileMap.get(a.candidateId);
      const candUser = userMap.get(a.candidateId);
      const job = jobMap.get(a.jobId);
      return [
        a.id,
        a.jobId,
        job?.title || '',
        candProfile?.fullName || candUser?.name || '',
        candProfile?.email || candUser?.email || '',
        a.stage,
        (a.tags || []).map((t) => t.label).join(', '),
        a.recruiterNotes || '',
        a.createdAt,
        a.updatedAt,
      ];
    }),
  ];

  const interviewRows: (string | number)[][] = [
    [
      'Interview ID',
      'Application ID',
      'Job Title',
      'Candidate',
      'Round Title',
      'Format',
      'Status',
      'Confirmed Date/Time',
      'Meeting Link / Location',
      'Updated At',
    ],
    ...allInterviews.map((iv) => {
      const candProfile = profileMap.get(iv.candidateId);
      const job = jobMap.get(iv.jobId);
      return [
        iv.id,
        iv.applicationId,
        job?.title || '',
        candProfile?.fullName || '',
        iv.roundTitle,
        iv.format,
        iv.status,
        iv.confirmedSlot
          ? iv.confirmedSlot.label || iv.confirmedSlot.startIso
          : 'Pending',
        iv.meetingLink || iv.location || '',
        iv.updatedAt,
      ];
    }),
  ];

  const feedbackItems = allInterviews.filter((iv) => Boolean(iv.feedback));
  const feedbackRows: (string | number)[][] = [
    [
      'Interview ID',
      'Job Title',
      'Candidate',
      'Reviewer',
      'Recommendation',
      'Overall Rating',
      'Strengths',
      'Concerns',
      'Submitted At',
    ],
    ...feedbackItems.map((iv) => {
      const fb = iv.feedback!;
      const candProfile = profileMap.get(iv.candidateId);
      const job = jobMap.get(iv.jobId);
      return [
        iv.id,
        job?.title || '',
        candProfile?.fullName || '',
        fb.submittedBy,
        fb.recommendation,
        fb.overallRating,
        fb.strengths,
        fb.concerns,
        fb.submittedAt,
      ];
    }),
  ];

  const messageRows: (string | number)[][] = [
    [
      'Thread ID',
      'Job Title',
      'Candidate',
      'Type',
      'Last Sender Role',
      'Last Message',
      'Last Message At',
    ],
    ...allThreads.map((t) => {
      const candProfile = profileMap.get(t.candidateId);
      const job = jobMap.get(t.jobId);
      return [
        t.id,
        job?.title || '',
        candProfile?.fullName || '',
        t.type,
        t.lastSenderRole,
        t.lastMessage,
        t.lastMessageAt,
      ];
    }),
  ];

  // Clear existing ranges cleanly before writing fresh rows
  await sheetsFetch(
    accessToken,
    `${SHEETS_API_BASE}/${encodeURIComponent(meta.spreadsheetId)}/values:batchClear`,
    {
      method: 'POST',
      body: JSON.stringify({
        ranges: REQUIRED_TABS.map((t) => `${t}!A:Z`),
      }),
    }
  );

  await sheetsFetch(
    accessToken,
    `${SHEETS_API_BASE}/${encodeURIComponent(meta.spreadsheetId)}/values:batchUpdate`,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          { range: 'Jobs!A1', values: jobsRows },
          { range: 'Candidates!A1', values: candidateRows },
          { range: 'Applications!A1', values: appRows },
          { range: 'Interviews!A1', values: interviewRows },
          { range: 'Feedback!A1', values: feedbackRows },
          { range: 'Messages!A1', values: messageRows },
        ],
      }),
    }
  );

  const connection: SheetConnectionInfo = {
    spreadsheetId: meta.spreadsheetId,
    spreadsheetUrl: meta.spreadsheetUrl,
    title: meta.title,
    lastSyncedAt: new Date().toISOString(),
    linkedByEmail: user.email,
  };
  await saveSheetConnection(user, connection);

  return {
    connection,
    counts: {
      Jobs: allJobs.length,
      Candidates: allProfiles.length,
      Applications: allApps.length,
      Interviews: allInterviews.length,
      Feedback: feedbackItems.length,
      Messages: allThreads.length,
    },
  };
}

export async function previewSheetData(
  accessToken: string,
  spreadsheetIdOverride?: string
): Promise<{
  connection: SheetConnectionInfo & { tabs: string[] };
  sheetsData: Record<string, string[][]>;
}> {
  const saved = await getSavedSheetConnection();
  const spreadsheetId = spreadsheetIdOverride || saved?.spreadsheetId;
  if (!spreadsheetId) {
    throw Object.assign(new Error('No Google Sheet is connected yet.'), { statusCode: 400 });
  }

  const meta = await ensureRequiredTabs(accessToken, spreadsheetId);
  const ranges = meta.tabs.slice(0, 6).map((t) => `${t}!A1:O25`);

  const query = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&');
  const batch = await sheetsFetch<{
    valueRanges?: { range: string; values?: string[][] }[];
  }>(
    accessToken,
    `${SHEETS_API_BASE}/${encodeURIComponent(meta.spreadsheetId)}/values:batchGet?${query}`
  );

  const sheetsData: Record<string, string[][]> = {};
  (batch.valueRanges || []).forEach((vr, idx) => {
    const tabName = meta.tabs[idx] || vr.range.split('!')[0] || `Sheet${idx + 1}`;
    sheetsData[tabName] = vr.values || [];
  });

  return {
    connection: {
      spreadsheetId: meta.spreadsheetId,
      spreadsheetUrl: meta.spreadsheetUrl,
      title: meta.title,
      lastSyncedAt: saved?.lastSyncedAt || new Date().toISOString(),
      linkedByEmail: saved?.linkedByEmail,
      tabs: meta.tabs,
    },
    sheetsData,
  };
}

export async function pullSheetUpdatesToDb(
  user: User,
  accessToken: string,
  spreadsheetIdOverride?: string
): Promise<{ updatedJobs: number; updatedCandidates: number; updatedApplications: number }> {
  const saved = await getSavedSheetConnection();
  const spreadsheetId = spreadsheetIdOverride || saved?.spreadsheetId;
  if (!spreadsheetId) {
    throw Object.assign(new Error('No Google Sheet is connected yet.'), { statusCode: 400 });
  }

  const meta = await ensureRequiredTabs(accessToken, spreadsheetId);
  const batch = await sheetsFetch<{
    valueRanges?: { range: string; values?: string[][] }[];
  }>(
    accessToken,
    `${SHEETS_API_BASE}/${encodeURIComponent(
      meta.spreadsheetId
    )}/values:batchGet?ranges=${encodeURIComponent('Jobs!A2:K500')}&ranges=${encodeURIComponent(
      'Candidates!A2:O500'
    )}&ranges=${encodeURIComponent('Applications!A2:J500')}`
  );

  const validJobStatuses = new Set(['draft', 'live', 'paused', 'closed']);
  const validStages = new Set([
    'applied',
    'screening',
    'shortlisted',
    'interview',
    'offer',
    'hired',
    'rejected',
  ]);

  let updatedJobs = 0;
  let updatedCandidates = 0;
  let updatedApplications = 0;
  const now = new Date().toISOString();

  const jobRows = batch.valueRanges?.[0]?.values || [];
  for (const row of jobRows) {
    const id = (row[0] || '').trim();
    const status = (row[3] || '').trim().toLowerCase();
    const openings = Number(row[6]);
    if (!id) continue;
    const patch: Record<string, any> = {};
    if (validJobStatuses.has(status)) patch.status = status;
    if (Number.isFinite(openings) && openings > 0) patch.openings = Math.round(openings);
    if (Object.keys(patch).length > 0) {
      patch.updatedAt = now;
      await db.update(jobs).set(patch).where(eq(jobs.id, id));
      updatedJobs++;
    }
  }

  const candidateRows = batch.valueRanges?.[1]?.values || [];
  for (const row of candidateRows) {
    const userId = (row[0] || '').trim();
    if (!userId) continue;
    const expectedCtc = Number(row[7]);
    const noticeDays = Number(row[8]);
    const laidOffRaw = (row[9] || '').trim().toLowerCase();
    const previousMnc = typeof row[10] === 'string' ? row[10].trim() : undefined;
    const lastWorkingDay = typeof row[11] === 'string' ? row[11].trim() : undefined;

    const patch: Record<string, any> = {};
    if (Number.isFinite(expectedCtc) && expectedCtc >= 0) patch.expectedCtc = expectedCtc;
    if (Number.isFinite(noticeDays) && noticeDays >= 0) patch.noticePeriodDays = Math.round(noticeDays);
    if (laidOffRaw === 'yes' || laidOffRaw === 'true' || laidOffRaw === '1') patch.isLaidOff = true;
    else if (laidOffRaw === 'no' || laidOffRaw === 'false' || laidOffRaw === '0') patch.isLaidOff = false;
    if (previousMnc !== undefined) patch.previousMnc = previousMnc;
    if (lastWorkingDay !== undefined) patch.lastWorkingDay = lastWorkingDay;

    if (Object.keys(patch).length > 0) {
      patch.availabilityConfirmedAt = now;
      patch.updatedAt = now;
      await db
        .update(candidateProfiles)
        .set(patch)
        .where(eq(candidateProfiles.userId, userId));
      updatedCandidates++;
    }
  }

  const appRows = batch.valueRanges?.[2]?.values || [];
  for (const row of appRows) {
    const id = (row[0] || '').trim();
    const stage = (row[5] || '').trim().toLowerCase();
    const notes = row[7];
    if (!id) continue;
    const patch: Record<string, any> = {};
    if (validStages.has(stage)) patch.stage = stage;
    if (typeof notes === 'string') patch.recruiterNotes = notes;
    if (Object.keys(patch).length > 0) {
      patch.updatedAt = now;
      await db.update(applications).set(patch).where(eq(applications.id, id));
      updatedApplications++;
    }
  }

  await saveSheetConnection(user, {
    spreadsheetId: meta.spreadsheetId,
    spreadsheetUrl: meta.spreadsheetUrl,
    title: meta.title,
    lastSyncedAt: now,
    linkedByEmail: user.email,
  });

  return { updatedJobs, updatedCandidates, updatedApplications };
}
