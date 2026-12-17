import { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { User } from '../models/User';
import { asyncHandler, HttpError } from '../utils/http';

declare global { namespace Express { interface Request { identity?: { id: string; role: string }; } } }
export const authenticate: RequestHandler = asyncHandler(async (req, _res, next) => {
  const match = /^Bearer (\S+)$/.exec(req.headers.authorization || '');
  if (!match) throw new HttpError(401, 'Authentication required');
  let payload: jwt.JwtPayload;
  try { payload = jwt.verify(match[1], env.JWT_SECRET, { algorithms: ['HS256'] }) as jwt.JwtPayload; }
  catch { throw new HttpError(401, 'Invalid or expired token'); }
  if (typeof payload.sub !== 'string' || !/^[a-f\d]{24}$/i.test(payload.sub)) throw new HttpError(401, 'Invalid token');
  const user = await User.findById(payload.sub);
  if (!user || user.status !== 'active') throw new HttpError(401, 'Account unavailable');
  req.identity = { id: String(user._id), role: String(user.role) };
  next();
});
export const authorize = (...roles: string[]): RequestHandler => (req, _res, next) => {
  if (!req.identity) return next(new HttpError(401, 'Authentication required'));
  if (!roles.includes(req.identity.role)) return next(new HttpError(403, 'Forbidden'));
  next();
};
