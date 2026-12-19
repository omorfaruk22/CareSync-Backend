import { Router } from 'express';
import { z } from 'zod';
import { AuditEvent } from '../../models/AuditEvent';
import { authenticate, authorize } from '../../middlewares/auth';
import { asyncHandler, ok } from '../../utils/http';
export const auditRoutes = Router();
auditRoutes.use(authenticate);
// Patients may review their own access events; administrators may audit all events.
auditRoutes.get('/mine', authorize('User'), asyncHandler(async (req, res) => {
  const { page, limit } = z.object({ page: z.coerce.number().int().min(1).max(100000).default(1), limit: z.coerce.number().int().min(1).max(100).default(25) }).strict().parse(req.query);
  const filter = { patient: req.identity!.id };
  const [events, total] = await Promise.all([AuditEvent.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit), AuditEvent.countDocuments(filter)]);
  return ok(res, { events, pagination: { total, page, pageSize: limit, totalPages: Math.ceil(total / limit) } });
}));
auditRoutes.get('/', authorize('Admin'), asyncHandler(async (req, res) => {
  const query = z.object({ patient: z.string().regex(/^[a-f\d]{24}$/i).optional(), page: z.coerce.number().int().min(1).max(100000).default(1), limit: z.coerce.number().int().min(1).max(100).default(25) }).strict().parse(req.query);
  const filter = query.patient ? { patient: query.patient } : {};
  const [events, total] = await Promise.all([AuditEvent.find(filter).sort({ createdAt: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit), AuditEvent.countDocuments(filter)]);
  return ok(res, { events, pagination: { total, page: query.page, pageSize: query.limit, totalPages: Math.ceil(total / query.limit) } });
}));
