import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { User } from '../models/User.js';
import { authOf, clearAuthCookie, requireAuth, setAuthCookie, signToken } from '../middleware/auth.js';
import { normalizePhone } from '../utils/helpers.js';
import { parseInput, unauthorized } from '../utils/http.js';
import { pinSchema } from './schemas.js';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  // Keyed per phone number: behind the Vercel → Railway proxy many users can share one IP.
  keyGenerator: (req) => {
    const phone = (req.body as { phone?: unknown } | undefined)?.phone;
    return `login:${typeof phone === 'string' ? normalizePhone(phone) : 'none'}`;
  },
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'TOO_MANY_ATTEMPTS', message: 'Te veel pogingen. Probeer het over 15 minuten opnieuw.' } },
});

// Constant-time-ish failure path so unknown phones and wrong PINs look the same.
const DUMMY_HASH = bcrypt.hashSync('arko-dummy-value', 10);

authRouter.post('/login', loginLimiter, async (req, res) => {
  const body = parseInput(z.object({ phone: z.string().min(6).max(30), pin: pinSchema }), req.body);
  const user = await User.findOne({ phone: normalizePhone(body.phone), role: 'WORKER' }).select('+pinCode');
  const ok = await bcrypt.compare(body.pin, user?.pinCode ?? DUMMY_HASH);
  if (!user || !ok || !user.isActive) throw unauthorized('Telefoonnummer of PIN onjuist');
  setAuthCookie(res, signToken(user._id.toString(), user.role));
  res.json({ user: { id: user._id.toString(), name: user.name, role: user.role, language: user.language } });
});

authRouter.post('/admin/login', loginLimiter, async (req, res) => {
  const body = parseInput(z.object({ phone: z.string().min(6).max(30), password: z.string().min(8).max(200) }), req.body);
  const user = await User.findOne({ phone: normalizePhone(body.phone), role: 'ADMIN' }).select('+passwordHash');
  const ok = await bcrypt.compare(body.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok || !user.isActive) throw unauthorized('Telefoonnummer of wachtwoord onjuist');
  setAuthCookie(res, signToken(user._id.toString(), user.role));
  res.json({ user: { id: user._id.toString(), name: user.name, role: user.role, language: user.language } });
});

authRouter.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, async (req, res) => {
  const { userId } = authOf(req);
  const user = await User.findById(userId).lean();
  if (!user) throw unauthorized();
  res.json({ user: { id: user._id.toString(), name: user.name, role: user.role, language: user.language, phone: user.phone } });
});

authRouter.patch('/me/language', requireAuth, async (req, res) => {
  const { userId } = authOf(req);
  const body = parseInput(z.object({ language: z.enum(['nl', 'tr', 'uz']) }), req.body);
  await User.updateOne({ _id: userId }, { $set: { language: body.language } });
  res.json({ ok: true });
});
