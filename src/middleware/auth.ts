import type { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  verifyAdminSessionToken,
  verifyUserSessionToken,
} from '../../server/adminAuth.ts';

export interface AuthUser {
  uid: string;
  email?: string;
  name?: string;
  picture?: string;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ ok: false, error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.split('Bearer ')[1]?.trim();
  if (!token) {
    res.status(401).json({ ok: false, error: 'Unauthorized: Empty token' });
    return;
  }

  const adminSession = verifyAdminSessionToken(token);
  if (adminSession) {
    req.user = {
      uid: adminSession.uid,
      email: adminSession.email,
      name: adminSession.name,
    };
    next();
    return;
  }

  const userSession = verifyUserSessionToken(token);
  if (userSession) {
    req.user = {
      uid: userSession.uid,
      email: userSession.email,
      name: userSession.name,
    };
    next();
    return;
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ ok: false, error: 'Unauthorized: Invalid token' });
  }
};
