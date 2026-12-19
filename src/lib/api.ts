const RAW_EXTERNAL_API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.trim() || '';
const EXTERNAL_API_URL = /^https?:\/\/\S+/i.test(RAW_EXTERNAL_API_URL)
  ? RAW_EXTERNAL_API_URL
  : '';

let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }
  return headers;
}

async function readJsonSafe<T = any>(res: Response): Promise<T> {
  const text = await res.text();
  if (!text) {
    throw new Error(`Empty response from server (${res.status})`);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(
      `Server returned an unexpected non-JSON response (${res.status}). Please refresh and try again.`
    );
  }
}

export async function callRpc<T = any>(
  action: string,
  payload: Record<string, any> = {}
): Promise<T> {
  const targetUrl = EXTERNAL_API_URL ? EXTERNAL_API_URL : '/api/rpc';
  const isExternal = Boolean(EXTERNAL_API_URL);

  const res = await fetch(targetUrl, {
    method: 'POST',
    credentials: isExternal ? 'omit' : 'include',
    headers: isExternal
      ? { 'Content-Type': 'text/plain;charset=utf-8' }
      : authHeaders(),
    body: JSON.stringify({
      action,
      payload,
    }),
  });

  const json = await readJsonSafe<{ ok?: boolean; data?: T; error?: string }>(res);
  if (!res.ok || !json.ok) {
    throw new Error(json?.error || `Request failed (${res.status})`);
  }
  return json.data as T;
}

export async function callAiEndpoint<T = any>(
  endpoint:
    | '/api/ai/parse-resume'
    | '/api/ai/parse-linkedin'
    | '/api/ai/parse-jd'
    | '/api/ai/auto-jdl'
    | '/api/ai/generate-job-description'
    | '/api/ai/suggest-questions'
    | '/api/ai/assistant'
    | '/api/ai/maps-grounding'
    | '/api/ai/reverse-geocode'
    | '/api/ai/transcribe',
  body: Record<string, any>
): Promise<T> {
  const res = await fetch(endpoint, {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const json = await readJsonSafe<{ ok?: boolean; data?: T; error?: string }>(res);
  if (!res.ok || !json.ok) {
    throw new Error(json?.error || 'AI service could not complete this request.');
  }
  return json.data as T;
}

export async function fetchMapsConfig(): Promise<{ apiKey: string }> {
  const res = await fetch('/api/config/maps', { method: 'GET' });
  const json = await readJsonSafe<{ ok?: boolean; data?: { apiKey: string } }>(res);
  if (!res.ok || !json.ok) {
    return { apiKey: '' };
  }
  return json.data as { apiKey: string };
}

export async function fetchGithubRepos(username: string): Promise<{
  username: string;
  repos: {
    id: string;
    title: string;
    description: string;
    techStack: string[];
    url: string;
    stars: number;
    period: string;
    source: 'github';
  }[];
  languages: string[];
}> {
  const res = await fetch(`/api/github/${encodeURIComponent(username.trim())}`, {
    method: 'GET',
    credentials: 'include',
    headers: inMemoryToken ? { Authorization: `Bearer ${inMemoryToken}` } : {},
  });
  const json = await readJsonSafe<{ ok?: boolean; data?: any; error?: string }>(res);
  if (!res.ok || !json.ok) {
    throw new Error(json?.error || 'Could not import GitHub repositories.');
  }
  return json.data;
}

export interface SheetConnectionInfo {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  lastSyncedAt: string;
  linkedByEmail?: string;
  tabs?: string[];
}

export async function fetchGoogleSheetStatus(): Promise<{
  connection: SheetConnectionInfo | null;
}> {
  const res = await fetch('/api/sheets/status', {
    method: 'GET',
    credentials: 'include',
    headers: authHeaders(),
  });
  const json = await readJsonSafe<{ ok?: boolean; data?: any; error?: string }>(res);
  if (!res.ok || !json.ok) {
    throw new Error(json?.error || 'Could not load Google Sheet status.');
  }
  return json.data;
}

export async function connectGoogleSheetBackend(
  googleAccessToken: string,
  payload: { spreadsheetIdOrUrl?: string; title?: string } = {}
): Promise<SheetConnectionInfo> {
  const res = await fetch('/api/sheets/connect', {
    method: 'POST',
    credentials: 'include',
    headers: {
      ...authHeaders(),
      'X-Google-Access-Token': `Bearer ${googleAccessToken}`,
    },
    body: JSON.stringify({ ...payload, googleAccessToken }),
  });
  const json = await readJsonSafe<{ ok?: boolean; data?: any; error?: string }>(res);
  if (!res.ok || !json.ok) {
    throw Object.assign(new Error(json?.error || 'Could not connect Google Sheet.'), {
      status: res.status,
    });
  }
  return json.data;
}

export async function pushDatabaseToGoogleSheet(
  googleAccessToken: string,
  spreadsheetId?: string
): Promise<{
  connection: SheetConnectionInfo;
  counts: Record<string, number>;
}> {
  const res = await fetch('/api/sheets/sync-push', {
    method: 'POST',
    credentials: 'include',
    headers: {
      ...authHeaders(),
      'X-Google-Access-Token': `Bearer ${googleAccessToken}`,
    },
    body: JSON.stringify({ spreadsheetId, googleAccessToken }),
  });
  const json = await readJsonSafe<{ ok?: boolean; data?: any; error?: string }>(res);
  if (!res.ok || !json.ok) {
    throw Object.assign(new Error(json?.error || 'Failed to sync data to Google Sheet.'), {
      status: res.status,
    });
  }
  return json.data;
}

export async function previewGoogleSheetBackend(
  googleAccessToken: string,
  spreadsheetId?: string
): Promise<{
  connection: SheetConnectionInfo;
  sheetsData: Record<string, string[][]>;
}> {
  const res = await fetch('/api/sheets/preview', {
    method: 'POST',
    credentials: 'include',
    headers: {
      ...authHeaders(),
      'X-Google-Access-Token': `Bearer ${googleAccessToken}`,
    },
    body: JSON.stringify({ spreadsheetId, googleAccessToken }),
  });
  const json = await readJsonSafe<{ ok?: boolean; data?: any; error?: string }>(res);
  if (!res.ok || !json.ok) {
    throw Object.assign(new Error(json?.error || 'Could not preview Google Sheet.'), {
      status: res.status,
    });
  }
  return json.data;
}

export async function pullGoogleSheetUpdates(
  googleAccessToken: string,
  spreadsheetId?: string
): Promise<{ updatedJobs: number; updatedCandidates?: number; updatedApplications: number }> {
  const res = await fetch('/api/sheets/sync-pull', {
    method: 'POST',
    credentials: 'include',
    headers: {
      ...authHeaders(),
      'X-Google-Access-Token': `Bearer ${googleAccessToken}`,
    },
    body: JSON.stringify({ spreadsheetId, googleAccessToken }),
  });
  const json = await readJsonSafe<{ ok?: boolean; data?: any; error?: string }>(res);
  if (!res.ok || !json.ok) {
    throw Object.assign(new Error(json?.error || 'Could not import updates from Google Sheet.'), {
      status: res.status,
    });
  }
  return json.data;
}

export async function fetchAdminAuthStatus(): Promise<{
  configured: boolean;
  source: 'env' | 'claimed' | 'unclaimed';
  email?: string;
}> {
  const res = await fetch('/api/auth/admin-status', { method: 'GET' });
  const json = await readJsonSafe<{ ok?: boolean; data?: any; error?: string }>(res);
  if (!res.ok || !json.ok) {
    throw new Error(json?.error || 'Could not check admin login status.');
  }
  return json.data;
}

export async function setupAdminPassword(
  email: string,
  password: string
): Promise<{ token: string; email: string }> {
  const res = await fetch('/api/auth/admin-setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const json = await readJsonSafe<{ ok?: boolean; data?: any; error?: string }>(res);
  if (!res.ok || !json.ok) {
    throw new Error(json?.error || 'Could not complete admin setup.');
  }
  return json.data;
}

export async function loginWithAdminPassword(
  email: string,
  password: string
): Promise<{ token: string; email: string }> {
  const res = await fetch('/api/auth/admin-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const json = await readJsonSafe<{ ok?: boolean; data?: any; error?: string }>(res);
  if (!res.ok || !json.ok) {
    throw new Error(json?.error || 'Invalid admin email or password.');
  }
  return json.data;
}

export interface PublicLandingJob {
  id: string;
  title: string;
  designation: string;
  companyName: string;
  hideCompany: boolean;
  function: string;
  industry: string;
  employmentType: string;
  workMode: string;
  locations: string[];
  openings: number;
  minExp: number;
  maxExp: number;
  minSalary: number;
  maxSalary: number;
  hideBudget: boolean;
  skills: string[];
  description: string;
  postingType: string;
  updatedAt: string;
}

export interface PublicLandingHub {
  name: string;
  city: string;
  highlight: string;
  liveRoles: number;
  localCandidates: number;
}

export interface PublicLandingData {
  jobs: PublicLandingJob[];
  hubs: PublicLandingHub[];
  stats: {
    liveJobs: number;
    companies: number;
    verifiedProfessionals: number;
    cities: number;
  };
}

export async function fetchPublicLandingData(): Promise<PublicLandingData> {
  const res = await fetch('/api/public/landing', { method: 'GET' });
  const json = await readJsonSafe<{ ok?: boolean; data?: PublicLandingData; error?: string }>(res);
  if (!res.ok || !json.ok || !json.data) {
    throw new Error(json?.error || 'Could not load public landing data.');
  }
  return json.data;
}

