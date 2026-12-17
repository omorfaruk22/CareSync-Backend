import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middlewares/auth';
import { Appointment } from '../../models/Appointment';
import { Doctor } from '../../models/Doctor';
import { SymptomLog } from '../../models/SymptomLog';
import { asyncHandler, HttpError, ok } from '../../utils/http';
export const recordRoutes = Router();
recordRoutes.use(authenticate);
recordRoutes.post('/symptoms', authorize('User'), asyncHandler(async (req, res) => {
  const body = z.object({ symptoms: z.string().trim().min(1).max(5000) }).strict().parse(req.body);
  return ok(res, await SymptomLog.create({ patient: req.identity!.id, symptoms: body.symptoms }), 'Symptom log created', 201);
}));
recordRoutes.get('/symptoms/me', authorize('User'), asyncHandler(async (req, res) => ok(res, await SymptomLog.find({ patient: req.identity!.id }).sort({ createdAt: -1 }).limit(200))));
recordRoutes.get('/patients/:patientId/symptoms', authorize('Operator'), asyncHandler(async (req, res) => {
  const patient = z.string().regex(/^[a-f\d]{24}$/i).parse(req.params.patientId);
  const doctor = await Doctor.findOne({ user: req.identity!.id });
  if (!doctor || !await Appointment.exists({ doctor: doctor._id, patient, status: { $in: ['Confirmed','In-Progress','Completed'] } })) throw new HttpError(403, 'No authorized consultation with this patient');
  return ok(res, await SymptomLog.find({ patient }).sort({ createdAt: -1 }).limit(200));
}));
