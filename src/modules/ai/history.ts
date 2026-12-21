import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { AiChatTurn } from '../../models/AiChatTurn';
import { authenticate, authorize } from '../../middlewares/auth';
import { asyncHandler, ok } from '../../utils/http';

export const aiHistoryRoutes = Router();
aiHistoryRoutes.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
aiHistoryRoutes.use(authenticate, authorize('User'));
aiHistoryRoutes.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 150, standardHeaders: true, legacyHeaders: false }));

// Never use the client's clock for expiration, ownership, or ordering.
aiHistoryRoutes.get('/', asyncHandler(async (req, res) => {
  const turns = await AiChatTurn.find({ user: req.identity!.id, expiresAt: { $gt: new Date() } })
    .sort({ createdAt: -1, _id: -1 }).limit(100)
    .select('turnId question reply recommendedDepartment createdAt expiresAt').lean();
  return ok(res, turns.reverse());
}));
aiHistoryRoutes.post('/', asyncHandler(async (req, res) => {
  const data = z.object({
    turnId: z.string().uuid(), question: z.string().trim().min(1).max(2000),
    reply: z.string().trim().min(1).max(5000), recommendedDepartment: z.string().trim().min(1).max(100).optional(),
  }).strict().parse(req.body);
  const now = new Date();
  await AiChatTurn.updateOne({ user: req.identity!.id, turnId: data.turnId }, {
    $setOnInsert: { user: req.identity!.id, ...data, createdAt: now, updatedAt: now, expiresAt: new Date(now.getTime() + 30 * 60_000) },
  }, { upsert: true, timestamps: false, runValidators: true });
  return ok(res, null, 'Chat turn saved');
}));
aiHistoryRoutes.delete('/', asyncHandler(async (req, res) => {
  await AiChatTurn.deleteMany({ user: req.identity!.id });
  return ok(res, null, 'Chat history deleted');
}));
