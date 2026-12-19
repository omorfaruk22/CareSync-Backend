import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Slot } from '../../models/Slot';
import { Doctor } from '../../models/Doctor';
import { authenticate, authorize } from '../../middlewares/auth';
import { asyncHandler, HttpError, ok } from '../../utils/http';
export const slotRoutes = Router();
const id = z.string().regex(/^[a-f\d]{24}$/i);
const input = z.object({ startAt: z.string().datetime({ offset: true }), endAt: z.string().datetime({ offset: true }), fee: z.number().min(0).max(10000000).refine(v => Math.abs(v * 100 - Math.round(v * 100)) < 1e-7, 'Fee must have at most two decimal places'), mode: z.enum(['In-Person','Online']) }).strict();
function validateTimes(start: Date, end: Date) {
  if (Number.isNaN(start.getTime()) || start.getTime() <= Date.now() || end <= start) throw new HttpError(400, 'Slot must be in the future with end after start');
}
slotRoutes.use(authenticate);
slotRoutes.get('/available', asyncHandler(async (req, res) => {
  const q = z.object({ doctor: id }).strict().parse(req.query);
  const doctor = await Doctor.findOne({ _id: q.doctor, verification: 'verified' });
  if (!doctor) throw new HttpError(404, 'Doctor not found');
  return ok(res, await Slot.find({ doctor: q.doctor, status: 'available', startAt: { $gt: new Date() } }).sort({ startAt: 1 }).limit(200));
}));
slotRoutes.get('/mine', authorize('Operator'), asyncHandler(async (req, res) => {
  const doctor = await Doctor.findOne({ user: req.identity!.id });
  if (!doctor) throw new HttpError(404, 'Doctor profile not found');
  return ok(res, await Slot.find({ doctor: doctor._id }).sort({ startAt: 1 }).limit(500));
}));
slotRoutes.post('/', authorize('Operator'), asyncHandler(async (req, res) => {
  const body = input.parse(req.body); const startAt = new Date(body.startAt); const endAt = new Date(body.endAt); validateTimes(startAt, endAt);
  const session = await mongoose.startSession();
  let result: unknown;
  try {
    await session.withTransaction(async () => {
      // This write serializes concurrent schedule mutations for the same doctor.
      const doctor = await Doctor.findOneAndUpdate({ user: req.identity!.id, verification: 'verified' }, { $inc: { scheduleVersion: 1 } }, { new: true, session });
      if (!doctor) throw new HttpError(403, 'A verified doctor profile is required');
      if (await Slot.exists({ doctor: doctor._id, startAt: { $lt: endAt }, endAt: { $gt: startAt } }).session(session)) throw new HttpError(409, 'Slot overlaps an existing slot');
      const [slot] = await Slot.create([{ doctor: doctor._id, clinic: doctor.clinic, doctorName: doctor.professionalName, startAt, endAt, fee: body.fee, mode: body.mode }], { session }); result = slot;
    });
  } finally { await session.endSession(); }
  return ok(res, result, 'Slot created', 201);
}));
slotRoutes.patch('/:id', authorize('Operator','Admin'), asyncHandler(async (req, res) => {
  const slotId = id.parse(req.params.id); const body = input.parse(req.body); const startAt = new Date(body.startAt); const endAt = new Date(body.endAt); validateTimes(startAt, endAt);
  const session = await mongoose.startSession(); let result: unknown;
  try { await session.withTransaction(async () => {
    const slot = await Slot.findById(slotId).session(session); if (!slot) throw new HttpError(404, 'Slot not found');
    const filter: Record<string, unknown> = { _id: slot.doctor }; if (req.identity!.role !== 'Admin') filter.user = req.identity!.id;
    const doctor = await Doctor.findOneAndUpdate(filter, { $inc: { scheduleVersion: 1 } }, { session }); if (!doctor) throw new HttpError(403, 'Forbidden');
    if (slot.status !== 'available') throw new HttpError(409, 'Reserved slots cannot be edited');
    if (await Slot.exists({ _id: { $ne: slot._id }, doctor: slot.doctor, startAt: { $lt: endAt }, endAt: { $gt: startAt } }).session(session)) throw new HttpError(409, 'Slot overlaps an existing slot');
    slot.set({ startAt, endAt, fee: body.fee, mode: body.mode }); await slot.save({ session }); result = slot;
  }); } finally { await session.endSession(); }
  return ok(res, result, 'Slot updated');
}));
slotRoutes.delete('/:id', authorize('Operator','Admin'), asyncHandler(async (req, res) => {
  const slot = await Slot.findById(id.parse(req.params.id)); if (!slot) throw new HttpError(404, 'Slot not found');
  if (req.identity!.role !== 'Admin' && !await Doctor.exists({ _id: slot.doctor, user: req.identity!.id })) throw new HttpError(403, 'Forbidden');
  const deleted = await Slot.findOneAndDelete({ _id: slot._id, status: 'available' }); if (!deleted) throw new HttpError(409, 'Reserved slots cannot be deleted');
  return ok(res, null, 'Slot deleted');
}));
