import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User, type Role } from '../models/User.js';
import { forbidden, unauthorized } from '../utils/http.js';

export const AUTH_COOKIE = 'arko_token';

export interface AuthContext {
  userId: string;
  role: Role;
  name: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

interface TokenPayload {
  sub: string;
  role: Role;
  iat: number;
}

/** Re-issue the cookie at most once per day, so the 400-day window slides forward with every visit. */
const RENEW_AFTER_SECONDS = 24 * 60 * 60;

export function signToken(userId: string, role: Role): string {
  return jwt.sign({ role } satisfies Omit<TokenPayload, 'sub' | 'iat'>, env.JWT_SECRET, {
    subject: userId,
    expiresIn: `${env.JWT_EXPIRES_DAYS}d`,
  });
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE, token, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: env.JWT_EXPIRES_DAYS * 24 * 60 * 60 * 1000,
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE, { httpOnly: true, secure: env.cookieSecure, sameSite: 'lax', path: '/' });
}

function readToken(req: Request): string | null {
  const cookie = (req.cookies as Record<string, string | undefined> | undefined)?.[AUTH_COOKIE];
  if (cookie) return cookie;
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7);
  return null;
}

/** Verifies the JWT and that the user still exists and is active (deactivation takes effect immediately). */
export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = readToken(req);
  if (!token) throw unauthorized();
  let payload: TokenPayload;
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);
    if (typeof decoded === 'string' || !decoded.sub || (decoded.role !== 'ADMIN' && decoded.role !== 'WORKER')) {
      throw new Error('bad payload');
    }
    payload = { sub: decoded.sub, role: decoded.role as Role, iat: decoded.iat ?? 0 };
  } catch {
    throw unauthorized('Sessie verlopen, log opnieuw in');
  }
  const user = await User.findById(payload.sub).select('name role isActive').lean();
  if (!user || !user.isActive) throw unauthorized('Account niet actief');
  req.auth = { userId: user._id.toString(), role: user.role, name: user.name };
  // Sliding session: stays logged in until the user presses "Uitloggen".
  if (Date.now() / 1000 - payload.iat > RENEW_AFTER_SECONDS) setAuthCookie(res, signToken(req.auth.userId, user.role));
  next();
}

export function requireRole(role: Role) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) throw unauthorized();
    if (req.auth.role !== role) throw forbidden();
    next();
  };
}

export function authOf(req: Request): AuthContext {
  if (!req.auth) throw unauthorized();
  return req.auth;
}
