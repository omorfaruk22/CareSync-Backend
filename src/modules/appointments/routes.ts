import { Router } from 'express';
import mongoose from 'mongoose';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { Appointment } from '../../models/Appointment';
import { Doctor } from '../../models/Doctor';
import { Slot } from '../../models/Slot';
import { env } from '../../config/env';
import { authenticate, authorize } from '../../middlewares/auth';
import { asyncHandler, HttpError, ok } from '../../utils/http';
export const appointmentRoutes = Router();
const id = z.string().regex(/^[a-f\d]{24}$/i);
appointmentRoutes.use(authenticate);
appointmentRoutes.post('/', authorize('User'), asyncHandler(async (req, res) => {
  const body = z.object({ slotId: id, doctorId: id }).strict().parse(req.body);
  const session = await mongoose.startSession(); let result: unknown;
  try { await session.withTransaction(async () => {
    // Serialize against verification changes and schedule edits for the doctor.
    const doctor = await Doctor.findOneAndUpdate({ _id: body.doctorId, verification: 'verified' }, { $inc: { scheduleVersion: 1 } }, { session });
    if (!doctor) throw new HttpError(404, 'Doctor not found');
    const slot = await Slot.findOneAndUpdate({ _id: body.slotId, doctor: body.doctorId, status: 'available', startAt: { $gt: new Date() } }, { $set: { status: 'reserved' } }, { new: true, session });
    if (!slot) throw new HttpError(409, 'Slot is unavailable or already booked');
    const [appointment] = await Appointment.create([{ patient: req.identity!.id, doctor: slot.doctor, slot: slot._id, clinic: slot.clinic, appointmentDate: slot.startAt, mode: slot.mode, amount: slot.fee, bookingReference: randomUUID(), reservationExpiresAt: new Date(Math.min(slot.startAt.getTime(), Date.now() + env.BOOKING_HOLD_MINUTES * 60000)) }], { session }); result = appointment;
  }); } finally { await session.endSession(); }
  return ok(res, result, 'Appointment reserved', 201);
}));
appointmentRoutes.get('/mine', authorize('User'), asyncHandler(async (req, res) => ok(res, await Appointment.find({ patient: req.identity!.id }).populate('doctor', 'professionalName').sort({ appointmentDate: -1 }).limit(500))));
appointmentRoutes.get('/queue', authorize('Operator'), asyncHandler(async (req, res) => {
  const doctor = await Doctor.findOne({ user: req.identity!.id }); if (!doctor) throw new HttpError(404, 'Doctor not found');
  return ok(res, await Appointment.find({ doctor: doctor._id }).populate('patient', 'name').sort({ appointmentDate: 1 }).limit(500));
}));
// Consent belongs to the patient, is appointment-specific and may be revoked.
appointmentRoutes.patch('/:id/history-consent', authorize('User'), asyncHandler(async (req, res) => {
  const { shareHistory } = z.object({ shareHistory: z.boolean() }).strict().parse(req.body);
  const appointment = await Appointment.findOneAndUpdate({ _id: id.parse(req.params.id), patient: req.identity!.id, status: { $in: ['Pending','Confirmed','In-Progress','Completed'] } }, { shareHistory }, { new: true });
  if (!appointment) throw new HttpError(404, 'Appointment not found');
  return ok(res, { id: appointment._id, shareHistory: appointment.shareHistory }, 'History consent updated');
}));
appointmentRoutes.get('/:id', asyncHandler(async (req, res) => {
  const appointment = await Appointment.findById(id.parse(req.params.id)); if (!appointment) throw new HttpError(404, 'Appointment not found');
  const owns = String(appointment.patient) === req.identity!.id || (req.identity!.role === 'Operator' && await Doctor.exists({ _id: appointment.doctor, user: req.identity!.id }));
  if (!owns && req.identity!.role !== 'Admin') throw new HttpError(403, 'Forbidden'); return ok(res, appointment);
}));
appointmentRoutes.post('/:id/cancel', authorize('User'), asyncHandler(async (req, res) => {
  const reason = z.object({ reason: z.string().max(1000).optional() }).strict().parse(req.body).reason;
  const session = await mongoose.startSession(); let result: unknown;
  try { await session.withTransaction(async () => {
    const appointment = await Appointment.findOneAndUpdate({ _id: id.parse(req.params.id), patient: req.identity!.id, status: 'Pending', paymentStatus: 'Unpaid', paymentLocked: { $ne: true } }, { status: 'Cancelled', cancelledAt: new Date(), cancellationReason: reason }, { new: true, session });
    if (!appointment) throw new HttpError(409, 'Pending unpaid appointment not found or cannot be cancelled');
    await Slot.updateOne({ _id: appointment.slot, status: 'reserved' }, { status: 'available' }, { session }); result = appointment;
  }); } finally { await session.endSession(); } return ok(res, result, 'Appointment cancelled');
}));
appointmentRoutes.patch('/:id/attendance', authorize('Operator'), asyncHandler(async (req, res) => {
  const { attended } = z.object({ attended: z.boolean() }).strict().parse(req.body);
  const doctor = await Doctor.findOne({ user: req.identity!.id });
  if (!doctor) throw new HttpError(403, 'Forbidden');
  const appointment = await Appointment.findOneAndUpdate({ _id: id.parse(req.params.id), doctor: doctor._id, status: { $in: ['Confirmed','In-Progress'] }, paymentStatus: 'Paid', refundState: { $nin: ['pending', 'refunded'] } }, { attended }, { new: true });
  if (!appointment) throw new HttpError(409, 'Appointment not found or cannot be updated');
  return ok(res, appointment, 'Attendance updated');
}));
appointmentRoutes.patch('/:id/progress', authorize('Operator'), asyncHandler(async (req, res) => {
  const body = z.object({ status: z.enum(['In-Progress','Completed']), attended: z.boolean().optional() }).strict().parse(req.body);
  const doctor = await Doctor.findOne({ user: req.identity!.id }); if (!doctor) throw new HttpError(403, 'Forbidden');
  const from = body.status === 'In-Progress' ? 'Confirmed' : 'In-Progress';
  const appointment = await Appointment.findOneAndUpdate({ _id: id.parse(req.params.id), doctor: doctor._id, status: from, paymentStatus: 'Paid', refundState: { $nin: ['pending','refunded'] } }, { status: body.status, ...(body.attended !== undefined ? { attended: body.attended } : {}) }, { new: true });
  if (!appointment) throw new HttpError(409, 'Appointment not found or invalid transition'); return ok(res, appointment);
}));
