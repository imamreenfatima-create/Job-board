import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { and, eq } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';
import { Modality, type LiveServerMessage } from '@google/genai';
import { db } from './src/db/index.ts';
import {
  applications,
  candidateProfiles,
  credits,
  jobs,
  settings,
  supportQueries,
  users,
} from './src/db/schema.ts';
import { ensureSeeded } from './src/db/seed.ts';
import { getOrCreateUser } from './src/db/users.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  getConfiguredAdminEmail,
  getEnvAdminPassword,
  hashAdminPassword,
  signAdminSessionToken,
  verifyAdminPasswordHash,
  verifyAdminSessionToken,
  verifyPlainPasswordConstantTime,
} from './server/adminAuth.ts';
import { runWeeklyAvailabilityReminderSweep } from './server/email.ts';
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
    email: decoded.email || `${decoded.uid}@hirexo.local`,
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
      adminEmails: 'amreen.fatima@hireginie.com,admin@hirexo.io',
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
      db.select().from(jobs).where(eq(jobs.status, 'live')).limit(8),
    ]);
    const prof = profRows[0];
    const jobTitleMap = new Map(liveJobs.map((j) => [j.id, j.title]));
    return JSON.stringify({
      profileCompleteness: prof?.completeness ?? 0,
      skills: prof?.skills ?? [],
      city: prof?.city ?? '',
      noticePeriodDays: prof?.noticePeriodDays ?? 30,
      applications: myApps.map((a) => ({
        jobTitle: jobTitleMap.get(a.jobId) || a.jobId,
        stage: a.stage,
      })),
      sampleLiveJobs: liveJobs.map((j) => ({
        title: j.title,
        company: j.hideCompany ? 'Confidential Company' : j.companyName,
        workMode: j.workMode,
        skills: j.skills,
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
        title: j.title,
        status: j.status,
        openings: j.openings,
      })),
      applicantCount: myApps.length,
      shortlistedCount: myApps.filter((a) => a.stage === 'shortlisted').length,
    });
  }

  const [allUsers, liveJobs, allQueries] = await Promise.all([
    db.select().from(users),
    db.select().from(jobs).where(eq(jobs.status, 'live')),
    db.select().from(supportQueries),
  ]);
  return JSON.stringify({
    totalUsers: allUsers.length,
    liveJobs: liveJobs.length,
    openSupportQueries: allQueries.filter((q) => q.status !== 'resolved').length,
  });
}

async function bootstrap() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));
  app.use(express.text({ type: 'text/plain', limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, data: { service: 'Hirexo', version: '2.0.0' } });
  });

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
          email: getConfiguredAdminEmail(),
        },
      });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Failed to check admin status.' });
    }
  });

  app.post('/api/auth/admin-setup', async (req, res) => {
    try {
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
        res.status(403).json({
          ok: false,
          error: `Admin setup is restricted to ${expectedEmail}.`,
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

      const token = signAdminSessionToken(expectedEmail);
      res.json({ ok: true, data: { token, email: expectedEmail } });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Admin setup failed.' });
    }
  });

  app.post('/api/auth/admin-login', async (req, res) => {
    try {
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
        res.status(401).json({ ok: false, error: 'Invalid admin email or password.' });
        return;
      }

      const token = signAdminSessionToken(expectedEmail);
      res.json({ ok: true, data: { token, email: expectedEmail } });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Admin sign-in failed.' });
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
            'User-Agent': 'Hirexo-Portal',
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
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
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
      const decoded = adminSession
        ? adminSession
        : await adminAuth.verifyIdToken(token);
      const user = await getOrCreateUser({
        uid: decoded.uid,
        email: decoded.email || `${decoded.uid}@hirexo.local`,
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
          systemInstruction: `You are Hirexo's live voice career and recruiting coach assisting ${user.name} (${user.role}).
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

  const port = 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Hirexo server listening on http://localhost:${port}`);

    // Warm up and self-heal DB immediately on boot
    ensureSeeded().catch((err) =>
      console.error('[Hirexo DB] Startup initialization warning:', err)
    );

    // Run weekly availability reminder sweep shortly after boot and every 6 hours
    setTimeout(() => {
      runWeeklyAvailabilityReminderSweep('weekly_auto')
        .then((res) => {
          if (res.sentCount > 0) {
            console.log(
              `[Hirexo Mailer] Dispatched ${res.sentCount} weekly Notice Period / LWD reminder email(s).`
            );
          }
        })
        .catch((err) => console.error('[Hirexo Mailer] Startup sweep error:', err));
    }, 12_000);

    setInterval(() => {
      runWeeklyAvailabilityReminderSweep('weekly_auto').catch((err) =>
        console.error('[Hirexo Mailer] Recurring sweep error:', err)
      );
    }, 6 * 60 * 60 * 1000);
  });
}

bootstrap();
