import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { Ticket } from '../../models/Ticket';
import { asyncHandler, ok } from '../../utils/http';
export const contactRoutes = Router();
contactRoutes.post('/', rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false }), asyncHandler(async (req, res) => {
  const body = z.object({ name: z.string().trim().min(1).max(120), email: z.string().trim().email().max(254).transform(v => v.toLowerCase()), subject: z.string().trim().min(1).max(200), message: z.string().trim().min(1).max(5000) }).strict().parse(req.body);
  const ticket = await Ticket.create(body);
  return ok(res, { id: ticket._id }, 'Support ticket submitted', 201);
}));
