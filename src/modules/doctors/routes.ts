import { Router } from 'express';
import { z } from 'zod';
import { Doctor } from '../../models/Doctor';
import { Department } from '../../models/Department';
import { authenticate, authorize } from '../../middlewares/auth';
import { escapeRegex } from '../../utils/regex';
import { asyncHandler, HttpError, ok } from '../../utils/http';

export const doctorRoutes = Router();
const objectId = z.string().regex(/^[a-f\d]{24}$/i);
export const doctorProfileSchema = z.object({ professionalName: z.string().trim().min(1).max(120), department: objectId, qualifications: z.array(z.string().min(1).max(200)).max(20), registrationNumber: z.string().min(1).max(100), licenseDocuments: z.array(z.string().url().max(2048)).min(1).max(20), location: z.string().trim().min(1).max(200), consultationFee: z.number().min(0).max(10000000), biography: z.string().max(5000).optional(), experience: z.number().min(0).max(100).optional() }).strict();
doctorRoutes.get('/', asyncHandler(async (req, res) => {
  const query = z.object({ department: objectId.optional(), location: z.string().trim().min(1).max(100).optional(), search: z.string().trim().min(1).max(100).optional(), minFee: z.coerce.number().min(0).optional(), maxFee: z.coerce.number().min(0).optional(), page: z.coerce.number().int().min(1).max(100000).default(1), limit: z.coerce.number().int().min(1).max(100).default(10), sort: z.enum(['rating','fee_asc','fee_desc','name','newest']).default('rating') }).strict().parse(req.query);
  if (query.minFee !== undefined && query.maxFee !== undefined && query.minFee > query.maxFee) throw new HttpError(400, 'Minimum fee cannot exceed maximum fee');
  const filter: Record<string, unknown> = { verification: 'verified' };
  if (query.department) filter.department = query.department;
  if (query.location) filter.location = { $regex: escapeRegex(query.location), $options: 'i' };
  if (query.search) filter.$or = [{ professionalName: { $regex: escapeRegex(query.search), $options: 'i' } }, { biography: { $regex: escapeRegex(query.search), $options: 'i' } }];
  if (query.minFee !== undefined || query.maxFee !== undefined) filter.consultationFee = { ...(query.minFee !== undefined ? { $gte: query.minFee } : {}), ...(query.maxFee !== undefined ? { $lte: query.maxFee } : {}) };
  const sorts = { rating: { averageRating: -1, _id: 1 }, fee_asc: { consultationFee: 1, _id: 1 }, fee_desc: { consultationFee: -1, _id: 1 }, name: { professionalName: 1, _id: 1 }, newest: { createdAt: -1, _id: 1 } } as const;
  const [doctors, total] = await Promise.all([Doctor.find(filter).populate('department', 'name').populate('clinic', 'name address').sort(sorts[query.sort]).skip((query.page - 1) * query.limit).limit(query.limit), Doctor.countDocuments(filter)]);
  return ok(res, { doctors, pagination: { total, page: query.page, pageSize: query.limit, totalPages: Math.ceil(total / query.limit) } });
}));
doctorRoutes.post('/', authenticate, authorize('Operator'), asyncHandler(async (req, res) => {
  const body = doctorProfileSchema.parse(req.body);
  if (!await Department.exists({ _id: body.department, active: true })) throw new HttpError(400, 'Active department required');
  const doctor = await Doctor.create({ ...body, user: req.identity!.id });
  return ok(res, { id: doctor._id, verification: doctor.verification }, 'Doctor application submitted', 201);
}));
doctorRoutes.patch('/me', authenticate, authorize('Operator'), asyncHandler(async (req, res) => {
  const body = doctorProfileSchema.partial().parse(req.body);
  if (body.department && !await Department.exists({ _id: body.department, active: true })) throw new HttpError(400, 'Active department required');
  // Changes require renewed review; never permit self-verification.
  const doctor = await Doctor.findOneAndUpdate({ user: req.identity!.id }, { ...body, verification: 'pending' }, { new: true, runValidators: true });
  if (!doctor) throw new HttpError(404, 'Doctor profile not found');
  return ok(res, doctor, 'Profile updated and sent for review');
}));
doctorRoutes.get('/me', authenticate, authorize('Operator'), asyncHandler(async (req, res) => {
  const doctor = await Doctor.findOne({ user: req.identity!.id }).select('+licenseDocuments').populate('department', 'name').populate('clinic', 'name address');
  if (!doctor) throw new HttpError(404, 'Doctor profile not found');
  return ok(res, doctor);
}));
doctorRoutes.get('/featured', asyncHandler(async (req, res) => {
  const query = z.object({ limit: z.coerce.number().int().min(1).max(24).default(6) }).strict().parse(req.query);
  const doctors = await Doctor.find({ verification: 'verified' }).populate('department', 'name').populate('clinic', 'name address').sort({ averageRating: -1, reviewCount: -1, _id: 1 }).limit(query.limit);
  return ok(res, doctors);
}));
doctorRoutes.get('/:id', asyncHandler(async (req, res) => {
  const id = objectId.parse(req.params.id);
  const doctor = await Doctor.findOne({ _id: id, verification: 'verified' }).populate('department', 'name description').populate('clinic', 'name address contact');
  if (!doctor) throw new HttpError(404, 'Doctor not found');
  return ok(res, doctor);
}));
