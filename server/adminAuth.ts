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
