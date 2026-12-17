import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Review } from '../../models/Review';
import { Appointment } from '../../models/Appointment';
import { Doctor } from '../../models/Doctor';
import { authenticate, authorize } from '../../middlewares/auth';
import { asyncHandler, HttpError, ok } from '../../utils/http';
export const reviewRoutes = Router();
const id = z.string().regex(/^[a-f\d]{24}$/i);
reviewRoutes.get('/doctor/:id', asyncHandler(async (req, res) => ok(res, await Review.find({ doctor: id.parse(req.params.id) }).select('rating feedback createdAt').sort({ createdAt: -1 }).limit(200))));
reviewRoutes.post('/', authenticate, authorize('User'), asyncHandler(async (req, res) => {
  const body = z.object({ appointmentId: id, rating: z.number().int().min(1).max(5), feedback: z.string().trim().min(1).max(3000) }).strict().parse(req.body);
  const session = await mongoose.startSession(); let result: unknown;
  try { await session.withTransaction(async () => {
    const appointment = await Appointment.findOne({ _id: body.appointmentId, patient: req.identity!.id, status: 'Completed' }).session(session);
    if (!appointment) throw new HttpError(403, 'Only a completed consultation can be reviewed');
    // Doctor write lock serializes rating recalculations.
    const doctor = await Doctor.findByIdAndUpdate(appointment.doctor, { $inc: { scheduleVersion: 1 } }, { session }); if (!doctor) throw new HttpError(404, 'Doctor not found');
    const [review] = await Review.create([{ patient: req.identity!.id, doctor: doctor._id, appointment: appointment._id, rating: body.rating, feedback: body.feedback }], { session });
    const [stats] = await Review.aggregate([{ $match: { doctor: doctor._id } }, { $group: { _id: null, average: { $avg: '$rating' }, count: { $sum: 1 } } }]).session(session);
    await Doctor.updateOne({ _id: doctor._id }, { averageRating: stats.average, reviewCount: stats.count }, { session }); result = review;
  }); } finally { await session.endSession(); }
  return ok(res, result, 'Review submitted', 201);
}));
