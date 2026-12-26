import crypto from 'node:crypto';

declare global {
  var _hirexoAdminSessionSecret: string | undefined;
}

const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function getConfiguredAdminEmail(): string {
  return (process.env.ADMIN_EMAIL || 'amreen.fatima@hireginie.com').trim().toLowerCase();
}

export function getEnvAdminPassword(): string {
  return (process.env.ADMIN_PASSWORD || '').trim();
}

function getSessionSecret(): string {
  const fromEnv = (process.env.ADMIN_SESSION_SECRET || '').trim();
  if (fromEnv) return fromEnv;
  if (!global._hirexoAdminSessionSecret) {
    global._hirexoAdminSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return global._hirexoAdminSessionSecret;
}

export function hashAdminPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyAdminPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const expected = Buffer.from(hexHash, 'hex');
    const actual = crypto.scryptSync(password, salt, expected.length);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function verifyPlainPasswordConstantTime(candidate: string, expected: string): boolean {
  const digestA = crypto.createHash('sha256').update(candidate).digest();
  const digestB = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function signAdminSessionToken(email: string): string {
  const payload = {
    typ: 'hirexo_admin',
    sub: 'usr_admin_1',
    email: email.trim().toLowerCase(),
    name: 'Amreen Fatima',
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAdminSessionToken(
  token: string
): { uid: string; email: string; name: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(encoded)
      .digest('base64url');
    const bufA = Buffer.from(sig, 'utf8');
    const bufB = Buffer.from(expectedSig, 'utf8');
    if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
      return null;
    }

    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      typ?: string;
      sub?: string;
      email?: string;
      name?: string;
      exp?: number;
    };
    if (
      parsed?.typ !== 'hirexo_admin' ||
      !parsed.email ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    if (parsed.email.toLowerCase() !== getConfiguredAdminEmail()) {
      return null;
    }
    return {
      uid: parsed.sub || 'usr_admin_1',
      email: parsed.email.toLowerCase(),
      name: parsed.name || 'Amreen Fatima',
    };
  } catch {
    return null;
  }
}

const MFA_TOKEN_TTL_MS = 10 * 60 * 1000;

export function normalizeMfaAnswer(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function hashMfaAnswer(answer: string): string {
  const normalized = normalizeMfaAnswer(answer);
  return hashAdminPassword(normalized);
}

export function verifyMfaAnswer(
  candidate: string,
  storedHash: string,
  envPlain?: string
): boolean {
  const normalizedCandidate = normalizeMfaAnswer(candidate);
  if (!normalizedCandidate) return false;
  if (envPlain && envPlain.trim()) {
    return verifyPlainPasswordConstantTime(normalizedCandidate, normalizeMfaAnswer(envPlain));
  }
  if (!storedHash) return false;
  return verifyAdminPasswordHash(normalizedCandidate, storedHash);
}

export function getAdminMfaConfig(settingsRow: {
  adminMfaQ1?: string | null;
  adminMfaA1Hash?: string | null;
  adminMfaQ2?: string | null;
  adminMfaA2Hash?: string | null;
}) {
  const envQ1 = (process.env.ADMIN_MFA_Q1 || '').trim();
  const envA1 = (process.env.ADMIN_MFA_A1 || '').trim();
  const envQ2 = (process.env.ADMIN_MFA_Q2 || '').trim();
  const envA2 = (process.env.ADMIN_MFA_A2 || '').trim();

  if (envQ1 && envA1 && envQ2 && envA2) {
    return {
      configured: true,
      source: 'env' as const,
      q1: envQ1,
      q2: envQ2,
      a1Hash: '',
      a2Hash: '',
      envA1,
      envA2,
    };
  }

  const q1 = String(settingsRow.adminMfaQ1 || '').trim();
  const q2 = String(settingsRow.adminMfaQ2 || '').trim();
  const a1Hash = String(settingsRow.adminMfaA1Hash || '').trim();
  const a2Hash = String(settingsRow.adminMfaA2Hash || '').trim();

  if (q1 && q2 && a1Hash && a2Hash) {
    return {
      configured: true,
      source: 'db' as const,
      q1,
      q2,
      a1Hash,
      a2Hash,
      envA1: '',
      envA2: '',
    };
  }

  return {
    configured: false,
    source: 'unconfigured' as const,
    q1: '',
    q2: '',
    a1Hash: '',
    a2Hash: '',
    envA1: '',
    envA2: '',
  };
}

export function signAdminMfaExportToken(email: string): string {
  const payload = {
    typ: 'hirexo_admin_mfa_export',
    email: email.trim().toLowerCase(),
    exp: Date.now() + MFA_TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAdminMfaExportToken(token: string, expectedEmail: string): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return false;
  try {
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(encoded)
      .digest('base64url');
    const bufA = Buffer.from(sig, 'utf8');
    const bufB = Buffer.from(expectedSig, 'utf8');
    if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
      return false;
    }
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      typ?: string;
      email?: string;
      exp?: number;
    };
    if (
      parsed?.typ !== 'hirexo_admin_mfa_export' ||
      !parsed.email ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return false;
    }
    return parsed.email.toLowerCase() === expectedEmail.trim().toLowerCase();
  } catch {
    return false;
  }
}

export function signUserSessionToken(user: {
  id: string;
  uid: string;
  email: string;
  name: string;
}): string {
  const payload = {
    typ: 'hireginie_user',
    sub: user.id,
    uid: user.uid,
    email: user.email.trim().toLowerCase(),
    name: user.name || user.email.split('@')[0] || 'Hireginie User',
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyUserSessionToken(
  token: string
): { sub: string; uid: string; email: string; name: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  try {
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(encoded)
      .digest('base64url');
    const bufA = Buffer.from(sig, 'utf8');
    const bufB = Buffer.from(expectedSig, 'utf8');
    if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      typ?: string;
      sub?: string;
      uid?: string;
      email?: string;
      name?: string;
      exp?: number;
    };
    if (
      parsed?.typ !== 'hireginie_user' ||
      !parsed.sub ||
      !parsed.uid ||
      !parsed.email ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return {
      sub: parsed.sub,
      uid: parsed.uid,
      email: parsed.email.toLowerCase(),
      name: parsed.name || parsed.email.split('@')[0] || 'Hireginie User',
    };
  } catch {
    return null;
  }
}

export function hashResetCode(email: string, code: string): string {
  const normalized = `${email.trim().toLowerCase()}:${code.trim()}`;
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(normalized)
    .digest('hex');
}

export function verifyResetCode(email: string, code: string, storedHash: string): boolean {
  if (!storedHash || !code.trim()) return false;
  try {
    const actual = Buffer.from(hashResetCode(email, code), 'hex');
    const expected = Buffer.from(storedHash, 'hex');
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
