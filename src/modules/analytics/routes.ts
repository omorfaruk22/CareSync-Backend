import { Router } from 'express';
import { authenticate, authorize } from '../../middlewares/auth';
import { Doctor } from '../../models/Doctor';
import { Appointment } from '../../models/Appointment';
import { Review } from '../../models/Review';
import { User } from '../../models/User';
import { asyncHandler, HttpError, ok } from '../../utils/http';
export const analyticsRoutes = Router();
analyticsRoutes.use(authenticate);
analyticsRoutes.get('/operator', authorize('Operator'), asyncHandler(async (req, res) => {
  const doctor = await Doctor.findOne({ user: req.identity!.id }); if (!doctor) throw new HttpError(404, 'Doctor not found');
  const [totals, monthly, ratings] = await Promise.all([
    Appointment.aggregate([{ $match: { doctor: doctor._id } }, { $group: { _id: '$doctor', appointments: { $sum: 1 }, completedAppointments: { $sum: { $cond: [{ $eq: ['$status', 'Completed'] }, 1, 0] } }, pendingAppointments: { $sum: { $cond: [{ $eq: ['$status', 'Pending'] }, 1, 0] } }, revenue: { $sum: { $cond: [{ $and: [{ $eq: ['$paymentStatus', 'Paid'] }, { $ne: ['$refundState', 'refunded'] }] }, '$amount', 0] } } } }, { $project: { _id: 0, appointments: 1, completedAppointments: 1, pendingAppointments: 1, revenue: 1 } }]),
    Appointment.aggregate([{ $match: { doctor: doctor._id, status: { $ne: 'Cancelled' } } }, { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$appointmentDate', timezone: 'UTC' } }, appointments: { $sum: 1 } } }, { $project: { _id: 0, month: '$_id', appointments: 1 } }, { $sort: { month: 1 } }]),
    Review.aggregate([{ $match: { doctor: doctor._id } }, { $group: { _id: '$doctor', averageRating: { $avg: '$rating' }, count: { $sum: 1 } } }, { $project: { _id: 0, averageRating: 1, count: 1 } }])
  ]);
  return ok(res, { totals: totals[0] || { appointments: 0, completedAppointments: 0, pendingAppointments: 0, revenue: 0 }, monthly, ratings: ratings[0] || { averageRating: 0, count: 0 } });
}));
analyticsRoutes.get('/admin', authorize('Admin'), asyncHandler(async (_req, res) => {
  const [revenue, users, activeAppointments, specialties] = await Promise.all([
    Appointment.aggregate([{ $match: { paymentStatus: 'Paid', refundState: { $ne: 'refunded' } } }, { $group: { _id: null, total: { $sum: '$amount' } } }, { $project: { _id: 0, total: 1 } }]),
    User.countDocuments(), Appointment.countDocuments({ status: { $in: ['Pending','Confirmed','In-Progress'] } }),
    Appointment.aggregate([{ $match: { status: { $ne: 'Cancelled' } } }, { $lookup: { from: 'doctors', localField: 'doctor', foreignField: '_id', as: 'doctor' } }, { $unwind: '$doctor' }, { $group: { _id: '$doctor.department', appointments: { $sum: 1 } } }, { $lookup: { from: 'departments', localField: '_id', foreignField: '_id', as: 'department' } }, { $unwind: '$department' }, { $project: { _id: 0, department: '$department.name', appointments: 1 } }, { $sort: { appointments: -1 } }, { $limit: 10 }])
  ]);
  return ok(res, { totalRevenue: revenue[0]?.total || 0, totalUsers: users, activeAppointments, topSpecialties: specialties });
}));
