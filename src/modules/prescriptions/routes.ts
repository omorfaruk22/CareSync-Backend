import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middlewares/auth';
import { auditRead } from '../audit/service';
import { Appointment } from '../../models/Appointment';
import { Doctor } from '../../models/Doctor';
import { Prescription } from '../../models/Prescription';
import { asyncHandler, HttpError, ok } from '../../utils/http';
export const prescriptionRoutes = Router();
const id = z.string().regex(/^[a-f\d]{24}$/i);
prescriptionRoutes.use(authenticate);
prescriptionRoutes.post('/', authorize('Operator'), asyncHandler(async (req, res) => {
  const body = z.object({ appointmentId: id, details: z.string().trim().min(1).max(10000), medicationInstructions: z.string().max(10000).optional(), consultationNotes: z.string().max(10000).optional(), draft: z.boolean().default(false) }).strict().parse(req.body);
  const doctor = await Doctor.findOne({ user: req.identity!.id });
  if (!doctor) throw new HttpError(403, 'Forbidden');
  const appointment = await Appointment.findOne({ _id: body.appointmentId, doctor: doctor._id, status: { $in: ['In-Progress','Completed'] } });
  if (!appointment) throw new HttpError(403, 'No authorized consultation');
  const prescription = await Prescription.create({ patient: appointment.patient, doctor: doctor._id, appointment: appointment._id, details: body.details, medicationInstructions: body.medicationInstructions, consultationNotes: body.consultationNotes, ...(body.draft ? {} : { issuedAt: new Date() }) });
  return ok(res, prescription, body.draft ? 'Prescription draft created' : 'Prescription issued', 201);
}));
// Operators may inspect and edit only their own unissued drafts.
prescriptionRoutes.get('/appointment/:appointmentId', authorize('Operator'), asyncHandler(async (req, res) => {
  const appointmentId = id.parse(req.params.appointmentId);
  const doctor = await Doctor.findOne({ user: req.identity!.id });
  if (!doctor) throw new HttpError(403, 'Forbidden');
  const prescription = await Prescription.findOne({ appointment: appointmentId, doctor: doctor._id });
  if (!prescription) throw new HttpError(404, 'Prescription not found');
  await auditRead(req, prescription.patient, 'prescription.read', prescription._id);
  return ok(res, prescription);
}));
prescriptionRoutes.patch('/:id', authorize('Operator'), asyncHandler(async (req, res) => {
  const fields = z.object({ details: z.string().trim().min(1).max(10000).optional(), medicationInstructions: z.string().max(10000).optional(), consultationNotes: z.string().max(10000).optional() }).strict().refine(v => Object.keys(v).length > 0, 'At least one field is required').parse(req.body);
  const doctor = await Doctor.findOne({ user: req.identity!.id });
  if (!doctor) throw new HttpError(403, 'Forbidden');
  const prescription = await Prescription.findOneAndUpdate({ _id: id.parse(req.params.id), doctor: doctor._id, issuedAt: { $exists: false } }, fields, { new: true, runValidators: true });
  if (!prescription) throw new HttpError(404, 'Draft not found or already issued');
  return ok(res, prescription, 'Draft updated');
}));
prescriptionRoutes.post('/:id/issue', authorize('Operator'), asyncHandler(async (req, res) => {
  const doctor = await Doctor.findOne({ user: req.identity!.id }); if (!doctor) throw new HttpError(403, 'Forbidden');
  const prescription = await Prescription.findOneAndUpdate({ _id: id.parse(req.params.id), doctor: doctor._id, issuedAt: { $exists: false } }, { issuedAt: new Date() }, { new: true });
  if (!prescription) throw new HttpError(404, 'Draft not found or already issued'); return ok(res, prescription, 'Prescription issued');
}));
prescriptionRoutes.get('/mine', authorize('User'), asyncHandler(async (req, res) => { await auditRead(req, req.identity!.id, 'prescription.read'); return ok(res, await Prescription.find({ patient: req.identity!.id, issuedAt: { $exists: true } }).sort({ createdAt: -1 }).limit(200)); }));
prescriptionRoutes.get('/:id', asyncHandler(async (req, res) => {
  const item = await Prescription.findById(id.parse(req.params.id)); if (!item) throw new HttpError(404, 'Prescription not found');
  const patient = req.identity!.role === 'User' && String(item.patient) === req.identity!.id && !!item.issuedAt;
  const doctor = req.identity!.role === 'Operator' && await Doctor.exists({ _id: item.doctor, user: req.identity!.id });
  if (!patient && !doctor) throw new HttpError(403, 'Forbidden');
  await auditRead(req, item.patient, 'prescription.read', item._id);
  return ok(res, item);
}));
prescriptionRoutes.get('/:id/notes/download', asyncHandler(async (req, res) => {
  const item = await Prescription.findById(id.parse(req.params.id)); if (!item) throw new HttpError(404, 'Prescription not found');
  const patient = req.identity!.role === 'User' && String(item.patient) === req.identity!.id && !!item.issuedAt;
  const doctor = req.identity!.role === 'Operator' && await Doctor.exists({ _id: item.doctor, user: req.identity!.id });
  if (!patient && !doctor) throw new HttpError(403, 'Forbidden');
  await auditRead(req, item.patient, 'notes.download', item._id);
  res.setHeader('Content-Disposition', 'attachment; filename="consultation-notes.txt"'); res.type('text/plain').send(item.consultationNotes || 'No consultation notes.');
}));
