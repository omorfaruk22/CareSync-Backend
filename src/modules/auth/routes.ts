import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import { env } from '../../config/env';
import { User } from '../../models/User';
import { asyncHandler, HttpError, ok } from '../../utils/http';

export const authRoutes = Router();
const email = z.string().trim().email().max(254).transform(v => v.toLowerCase());
const password = z.string().min(6).max(72).regex(/[A-Z]/).regex(/[a-z]/).refine(v => Buffer.byteLength(v, 'utf8') <= 72, 'Password exceeds bcrypt byte limit');
const tokenFor = (id: string) => jwt.sign({}, env.JWT_SECRET, { subject: id, expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'], algorithm: 'HS256' });
authRoutes.post('/register', asyncHandler(async (req, res) => {
  const body = z.object({ name: z.string().trim().min(1).max(120), email, password, role: z.enum(['User','Operator']), avatar: z.string().url().max(2048).optional() }).strict().parse(req.body);
  const user = await User.create({ name: body.name, email: body.email, passwordHash: await bcrypt.hash(body.password, 12), role: body.role, avatar: body.avatar });
  return ok(res, { user, token: tokenFor(String(user._id)) }, 'Registered', 201);
}));
authRoutes.post('/login', asyncHandler(async (req, res) => {
  const body = z.object({ email, password: z.string().min(1).max(72) }).strict().parse(req.body);
  const user = await User.findOne({ email: body.email }).select('+passwordHash');
  if (!user?.passwordHash || !(await bcrypt.compare(body.password, String(user.passwordHash))) || user.status !== 'active') throw new HttpError(401, 'Invalid credentials or inactive account');
  return ok(res, { user, token: tokenFor(String(user._id)) }, 'Logged in');
}));
authRoutes.post('/google', asyncHandler(async (req, res) => {
  const { credential, role } = z.object({ credential: z.string().min(1).max(10000), role: z.enum(['User','Operator']).default('User') }).strict().parse(req.body);
  if (!env.GOOGLE_CLIENT_ID) throw new HttpError(503, 'Google sign-in is not configured');
  let info;
  try { info = (await new OAuth2Client(env.GOOGLE_CLIENT_ID).verifyIdToken({ idToken: credential, audience: env.GOOGLE_CLIENT_ID })).getPayload(); }
  catch { throw new HttpError(401, 'Invalid Google credential'); }
  if (!info?.sub || !info.email || !info.email_verified) throw new HttpError(401, 'Verified Google email required');
  let user = await User.findOne({ googleId: info.sub });
  if (!user) {
    // Never link an existing account merely because an external provider reports its email.
    if (await User.exists({ email: info.email.toLowerCase() })) throw new HttpError(409, 'Email already registered; sign in using your existing method');
    user = await User.create({ name: info.name || 'Google user', email: info.email.toLowerCase(), googleId: info.sub, avatar: info.picture || '', role });
  }
  if (user.status !== 'active') throw new HttpError(401, 'Account unavailable');
  return ok(res, { user, token: tokenFor(String(user._id)) }, 'Logged in');
}));
