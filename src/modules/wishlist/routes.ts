import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middlewares/auth';
import { Doctor } from '../../models/Doctor';
import { Wishlist } from '../../models/Wishlist';
import { asyncHandler, HttpError, ok } from '../../utils/http';

export const wishlistRoutes = Router();
const id = z.string().regex(/^[a-f\d]{24}$/i);
wishlistRoutes.use((_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
wishlistRoutes.use(authenticate, authorize('User')); 
wishlistRoutes.get('/', asyncHandler(async (req, res) => {
  const q = z.object({ page: z.coerce.number().int().min(1).max(100000).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) }).strict().parse(req.query);
  const filter = { patient: req.identity!.id };
  const [items, total] = await Promise.all([
    Wishlist.find(filter).sort({ createdAt: -1, _id: 1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
    Wishlist.countDocuments(filter),
  ]);
  const doctors = await Doctor.find({ _id: { $in: items.map(item => item.doctor) }, verification: 'verified' })
    .select('professionalName department location consultationFee averageRating reviewCount').populate('department', 'name').lean();
  const byId = new Map(doctors.map(doctor => [String(doctor._id), doctor]));
  // Preserve the identifier so a subsequently de-listed entry can still be removed.
  const result = items.map(item => ({ doctorId: String(item.doctor), savedAt: item.createdAt, doctor: byId.get(String(item.doctor)) ?? null }));
  return ok(res, { items: result, pagination: { total, page: q.page, pageSize: q.limit, totalPages: Math.ceil(total / q.limit) } });
}));
wishlistRoutes.post('/', asyncHandler(async (req, res) => {
  const { doctorId } = z.object({ doctorId: id }).strict().parse(req.body);
  if (!await Doctor.exists({ _id: doctorId, verification: 'verified' })) throw new HttpError(404, 'Verified specialist not found');
  const item = await Wishlist.findOneAndUpdate({ patient: req.identity!.id, doctor: doctorId }, { $setOnInsert: { patient: req.identity!.id, doctor: doctorId } }, { upsert: true, new: true, setDefaultsOnInsert: true });
  return ok(res, item, 'Specialist saved');
}));
wishlistRoutes.delete('/:doctorId', asyncHandler(async (req, res) => {
  await Wishlist.deleteOne({ patient: req.identity!.id, doctor: id.parse(req.params.doctorId) });
  return ok(res, null, 'Specialist removed from wishlist');
}));
