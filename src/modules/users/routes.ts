import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/auth';
import { User } from '../../models/User';
import { asyncHandler, HttpError, ok } from '../../utils/http';
export const userRoutes = Router();
userRoutes.use(authenticate);
userRoutes.get('/me', asyncHandler(async (req, res) => ok(res, await User.findById(req.identity!.id))));
userRoutes.patch('/me', asyncHandler(async (req, res) => {
  const body = z.object({ name: z.string().trim().min(1).max(120).optional(), bio: z.string().max(3000).optional(), phone: z.string().max(40).optional(), avatar: z.string().url().max(2048).optional() }).strict().parse(req.body);
  const user = await User.findByIdAndUpdate(req.identity!.id, body, { new: true, runValidators: true });
  if (!user) throw new HttpError(404, 'User not found');
  return ok(res, user, 'Profile updated');
}));
userRoutes.get('/:id', asyncHandler(async (req, res) => {
  if (req.identity!.id !== req.params.id && req.identity!.role !== 'Admin') throw new HttpError(403, 'Forbidden');
  const user = await User.findById(req.params.id);
  if (!user) throw new HttpError(404, 'User not found');
  return ok(res, user);
}));
