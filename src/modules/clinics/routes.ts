import { Router } from 'express';
import { Clinic } from '../../models/Clinic';
import { asyncHandler, HttpError, ok } from '../../utils/http';
export const clinicRoutes = Router();
clinicRoutes.get('/', asyncHandler(async (_req, res) => ok(res, await Clinic.find({ active: true }).sort({ name: 1 }))));
clinicRoutes.get('/:id', asyncHandler(async (req, res) => { const item = await Clinic.findOne({ _id: req.params.id, active: true }); if (!item) throw new HttpError(404, 'Clinic not found'); return ok(res, item); }));
