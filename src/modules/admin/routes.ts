import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { authenticate, authorize } from '../../middlewares/auth';
import { Appointment } from '../../models/Appointment';
import { Payment } from '../../models/Payment';
import { Ticket } from '../../models/Ticket';
import { User } from '../../models/User';
import { Doctor } from '../../models/Doctor';
import { Department } from '../../models/Department';
import { Clinic } from '../../models/Clinic';
import { doctorProfileSchema } from '../doctors/routes';
import { asyncHandler, HttpError, ok } from '../../utils/http';
export const adminRoutes = Router();
adminRoutes.use(authenticate, authorize('Admin'));
// Profile creation links to an existing active operator; it never creates credentials or auto-verifies a doctor.
const objectId = z.string().regex(/^[a-f\d]{24}$/i);
// Admin-entered applications may omit documents; they remain pending review.
const adminDoctorProfile = doctorProfileSchema.extend({ licenseDocuments: z.array(z.string().url().max(2048)).max(20).optional() });
const adminDoctorCreate = adminDoctorProfile.extend({ operatorId: objectId });
adminRoutes.get('/doctors', asyncHandler(async (req, res) => {
  const query = z.object({ page: z.coerce.number().int().min(1).max(100000).default(1), limit: z.coerce.number().int().min(1).max(100).default(20), status: z.enum(['pending','verified','rejected']).optional() }).strict().parse(req.query);
  const filter = query.status ? { verification: query.status } : {};
  const [doctors, total] = await Promise.all([
    Doctor.find(filter).populate('user', 'name email status').populate('department', 'name').sort({ createdAt: -1, _id: 1 }).skip((query.page - 1) * query.limit).limit(query.limit),
    Doctor.countDocuments(filter),
  ]);
  return ok(res, { doctors, pagination: { total, page: query.page, pageSize: query.limit, totalPages: Math.ceil(total / query.limit) } });
}));
adminRoutes.post('/doctors', asyncHandler(async (req, res) => {
  const { operatorId, ...profile } = adminDoctorCreate.parse(req.body);
  const session = await mongoose.startSession(); let result: unknown;
  try { await session.withTransaction(async () => {
    // Write the operator document to serialize against concurrent role/status changes.
    const operator = await User.findOneAndUpdate({ _id: operatorId, role: 'Operator', status: 'active' }, { $set: { status: 'active' } }, { new: true, session });
    if (!operator) throw new HttpError(400, 'Active operator account required');
    if (!await Department.exists({ _id: profile.department, active: true }).session(session)) throw new HttpError(400, 'Active department required');
    if (await Doctor.exists({ user: operatorId }).session(session)) throw new HttpError(409, 'Operator already has a doctor profile');
    const [doctor] = await Doctor.create([{ ...profile, user: operatorId, verification: 'pending' }], { session });
    result = { id: doctor._id, verification: doctor.verification };
  }); } finally { await session.endSession(); }
  return ok(res, result, 'Doctor profile created for review', 201);
}));
adminRoutes.patch('/doctors/:id', asyncHandler(async (req, res) => {
  const doctorId = objectId.parse(req.params.id);
  const changes = adminDoctorProfile.partial().refine(v => Object.keys(v).length > 0).parse(req.body);
  if (changes.department && !await Department.exists({ _id: changes.department, active: true })) throw new HttpError(400, 'Active department required');
  // Even an admin edit requires fresh verification; never permit verification or user changes here.
  const doctor = await Doctor.findByIdAndUpdate(doctorId, { $set: { ...changes, verification: 'pending' } }, { new: true, runValidators: true });
  if (!doctor) throw new HttpError(404, 'Doctor not found');
  return ok(res, doctor, 'Doctor profile updated and sent for review');
}));
adminRoutes.delete('/doctors/:id', asyncHandler(async (req, res) => {
  // De-list only. Historical appointments, slots, payments and the operator account remain intact.
  const doctorId = objectId.parse(req.params.id);
  const doctor = await Doctor.findByIdAndUpdate(doctorId, { $set: { verification: 'rejected' } }, { new: true, runValidators: true });
  if (!doctor) throw new HttpError(404, 'Doctor not found');
  return ok(res, doctor, 'Doctor removed from public listing');
}));
adminRoutes.get('/doctor-applications', asyncHandler(async (_req, res) => ok(res, await Doctor.find({ verification: 'pending' }).select('+licenseDocuments').populate('user', 'name email status').populate('department'))));
adminRoutes.patch('/doctors/:id/verification', asyncHandler(async (req, res) => {
  const { verification } = z.object({ verification: z.enum(['pending','verified','rejected']) }).strict().parse(req.body);
  const session = await mongoose.startSession(); let result: unknown;
  try { await session.withTransaction(async () => {
    const doctor = await Doctor.findById(req.params.id).session(session);
    if (!doctor) throw new HttpError(404, 'Doctor not found');
    if (verification === 'verified' && !await User.exists({ _id: doctor.user, role: 'Operator', status: 'active' }).session(session)) throw new HttpError(409, 'Only an active operator can be verified');
    doctor.verification = verification; await doctor.save({ session }); result = doctor;
  }); } finally { await session.endSession(); }
  return ok(res, result);
}));
// Clinic affiliation must be verified by an administrator, not self-asserted.
adminRoutes.patch('/doctors/:id/clinic', asyncHandler(async (req, res) => {
  const { clinicId } = z.object({ clinicId: z.string().regex(/^[a-f\d]{24}$/i).nullable() }).strict().parse(req.body);
  if (clinicId && !await Clinic.exists({ _id: clinicId, active: true })) throw new HttpError(400, 'Active clinic required');
  const update = clinicId ? { $set: { clinic: clinicId } } : { $unset: { clinic: 1 } };
  const doctor = await Doctor.findByIdAndUpdate(req.params.id, update, { new: true });
  if (!doctor) throw new HttpError(404, 'Doctor not found');
  return ok(res, doctor, 'Clinic affiliation updated');
}));
adminRoutes.get('/users', asyncHandler(async (_req, res) => ok(res, await User.find().limit(100))));
adminRoutes.patch('/users/:id', asyncHandler(async (req, res) => {
  const body = z.object({ status: z.enum(['active','suspended']).optional(), role: z.enum(['User','Operator','Admin']).optional() }).strict().refine(v => Object.keys(v).length > 0);
  const update = body.parse(req.body);
  if (req.identity!.id === req.params.id) throw new HttpError(403, 'Cannot change your own role or status');
  const session = await mongoose.startSession(); let result: unknown;
  try { await session.withTransaction(async () => {
    const user = await User.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true, session });
    if (!user) throw new HttpError(404, 'User not found');
    if (update.status === 'suspended' || (update.role && update.role !== 'Operator')) await Doctor.updateOne({ user: user._id }, { verification: 'pending' }, { session });
    result = user;
  }); } finally { await session.endSession(); }
  return ok(res, result);
}));
const dep = z.object({ name: z.string().trim().min(1).max(100), description: z.string().max(2000).optional(), active: z.boolean().optional() }).strict();
// Admins must be able to see inactive departments so they can restore them.
adminRoutes.get('/departments', asyncHandler(async (_req, res) => ok(res, await Department.find().sort({ name: 1 }))));
adminRoutes.post('/departments', asyncHandler(async (req, res) => ok(res, await Department.create(dep.parse(req.body)), 'Created', 201)));
// Soft delete preserves existing doctor and appointment references. Repeat calls are idempotent.
adminRoutes.delete('/departments/:id', asyncHandler(async (req, res) => {
  const departmentId = z.string().regex(/^[a-f\d]{24}$/i).parse(req.params.id);
  const item = await Department.findByIdAndUpdate(departmentId, { $set: { active: false } }, { new: true, runValidators: true });
  if (!item) throw new HttpError(404, 'Department not found');
  return ok(res, item, 'Department deactivated');
}));
adminRoutes.patch('/departments/:id', asyncHandler(async (req, res) => { const item = await Department.findByIdAndUpdate(req.params.id, dep.partial().parse(req.body), { new: true, runValidators: true }); if (!item) throw new HttpError(404, 'Department not found'); return ok(res, item); }));
const clinic = z.object({ name: z.string().trim().min(1).max(160), address: z.string().min(1).max(500), contact: z.string().max(300).optional(), description: z.string().max(2000).optional(), active: z.boolean().optional() }).strict();
adminRoutes.post('/clinics', asyncHandler(async (req, res) => ok(res, await Clinic.create(clinic.parse(req.body)), 'Created', 201)));
adminRoutes.patch('/clinics/:id', asyncHandler(async (req, res) => { const item = await Clinic.findByIdAndUpdate(req.params.id, clinic.partial().parse(req.body), { new: true, runValidators: true }); if (!item) throw new HttpError(404, 'Clinic not found'); return ok(res, item); }));

adminRoutes.get('/tickets', asyncHandler(async (_req, res) => ok(res, await Ticket.find().sort({ createdAt: -1 }).limit(100))));
adminRoutes.patch('/tickets/:id', asyncHandler(async (req, res) => { const { status } = z.object({ status: z.enum(['open', 'in-progress', 'closed']) }).strict().parse(req.body); const ticket = await Ticket.findByIdAndUpdate(req.params.id, { status }, { new: true, runValidators: true }); if (!ticket) throw new HttpError(404, 'Ticket not found'); return ok(res, ticket); }));

adminRoutes.get('/appointments', asyncHandler(async (_req, res) => ok(res, await Appointment.find().sort({ createdAt: -1 }).limit(500))));
adminRoutes.get('/payments', asyncHandler(async (_req, res) => ok(res, await Payment.find().sort({ createdAt: -1 }).limit(500))));
