import { Router } from 'express';
import { Department } from '../../models/Department';
import { asyncHandler, HttpError, ok } from '../../utils/http';
export const departmentRoutes = Router();
departmentRoutes.get('/', asyncHandler(async (_req, res) => ok(res, await Department.find({ active: true }).sort({ name: 1 }))));
departmentRoutes.get('/:id', asyncHandler(async (req, res) => { const item = await Department.findOne({ _id: req.params.id, active: true }); if (!item) throw new HttpError(404, 'Department not found'); return ok(res, item); }));
