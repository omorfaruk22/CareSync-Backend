import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middlewares/auth';
import { auditRead } from '../audit/service';
import { Appointment } from '../../models/Appointment';
import { Doctor } from '../../models/Doctor';
import { Prescription } from '../../models/Prescription';
import { SymptomLog } from '../../models/SymptomLog';
import { asyncHandler, HttpError, ok } from '../../utils/http';
export const recordRoutes = Router();
recordRoutes.use(authenticate);
recordRoutes.post('/symptoms', authorize('User'), asyncHandler(async (req, res) => {
  const body = z.object({ symptoms: z.string().trim().min(1).max(5000) }).strict().parse(req.body);
  return ok(res, await SymptomLog.create({ patient: req.identity!.id, symptoms: body.symptoms }), 'Symptom log created', 201);
}));
recordRoutes.get('/symptoms/me', authorize('User'), asyncHandler(async (req, res) => { await auditRead(req, req.identity!.id, 'symptoms.read'); return ok(res, await SymptomLog.find({ patient: req.identity!.id }).sort({ createdAt: -1 }).limit(200)); }));
async function authorizedPatient(doctorUser: string, patient: string) {
  const doctor = await Doctor.findOne({ user: doctorUser });
  const now = Date.now();
  // Sharing is limited to a window around a paid consultation and can be revoked at any time.
  const access = doctor && await Appointment.exists({ doctor: doctor._id, patient, shareHistory: true, status: { $in: ['Confirmed','In-Progress','Completed'] }, appointmentDate: { $gte: new Date(now - 30 * 86400000), $lte: new Date(now + 7 * 86400000) } });
  if (!access) throw new HttpError(403, 'Patient consent and an eligible consultation are required');
}
recordRoutes.get('/patients/:patientId/symptoms', authorize('Operator'), asyncHandler(async (req, res) => {
  const patient = z.string().regex(/^[a-f\d]{24}$/i).parse(req.params.patientId);
  await authorizedPatient(req.identity!.id, patient);
  await auditRead(req, patient, 'symptoms.read');
  return ok(res, await SymptomLog.find({ patient }).sort({ createdAt: -1 }).limit(200));
}));
recordRoutes.get('/patients/:patientId/history', authorize('Operator'), asyncHandler(async (req, res) => {
  const patient = z.string().regex(/^[a-f\d]{24}$/i).parse(req.params.patientId);
  await authorizedPatient(req.identity!.id, patient);
  await auditRead(req, patient, 'history.read');
  const [symptoms, prescriptions] = await Promise.all([
    SymptomLog.find({ patient }).sort({ createdAt: -1 }).limit(200),
    Prescription.find({ patient, issuedAt: { $exists: true } }).sort({ createdAt: -1 }).limit(200),
  ]);
  return ok(res, { symptoms, prescriptions });
}));
