import { Router } from 'express';
import mongoose from 'mongoose';
import { randomBytes } from 'crypto';
import { z } from 'zod';
import { Appointment } from '../../models/Appointment';
import { Refund } from '../../models/Refund';
import { Payment } from '../../models/Payment';
import { User } from '../../models/User';
import { Doctor } from '../../models/Doctor';
import { authenticate, authorize } from '../../middlewares/auth';
import { gatewayConfig, gatewayHost, gatewayFetch, verifyPayment, reconcilePayment } from './gateway';
import { paymentGatewayResponseKind } from './diagnostics';
import { env } from '../../config/env';
import { asyncHandler, HttpError, ok } from '../../utils/http';
export const paymentRoutes = Router();
const id = z.string().regex(/^[a-f\d]{24}$/i);
// A browser callback is never considered payment proof; validate server-to-server first.
paymentRoutes.post('/success', asyncHandler(async (req, res) => {
  const { val_id } = z.object({ val_id: z.string().min(1).max(255) }).passthrough().parse(req.body);
  await verifyPayment(val_id);
  return res.redirect(303, new URL('/payment/success', env.CLIENT_URL).toString());
}));
paymentRoutes.post('/ipn', asyncHandler(async (req, res) => {
  const { val_id } = z.object({ val_id: z.string().min(1).max(255) }).passthrough().parse(req.body);
  return ok(res, await verifyPayment(val_id), 'Payment verified');
}));
for (const [route, target] of [['/fail','fail'], ['/cancel','cancel']] as const) paymentRoutes.post(route, asyncHandler(async (req, res) => {
  // The callback cannot unlock anything unless an independent gateway query confirms a terminal state.
  const parsed = z.object({ tran_id: z.string().regex(/^[a-zA-Z0-9-]{20,40}$/) }).passthrough().safeParse(req.body);
  if (parsed.success) {
    try { await reconcilePayment(parsed.data.tran_id); }
    catch (err) { if (!(err instanceof HttpError) || ![404, 409, 502, 503].includes(err.status)) throw err; }
  }
  return res.redirect(303, new URL(`/payment/${target}`, env.CLIENT_URL).toString());
}));
paymentRoutes.use(authenticate);
paymentRoutes.post('/initialize', authorize('User'), asyncHandler(async (req, res) => {
  const { appointmentId } = z.object({ appointmentId: id }).strict().parse(req.body); const c = gatewayConfig();
  const user = await User.findById(req.identity!.id); if (!user) throw new HttpError(401, 'Account unavailable');
  const session = await mongoose.startSession(); let payment: any;
  try { await session.withTransaction(async () => {
    const appt = await Appointment.findOneAndUpdate({ _id: appointmentId, patient: req.identity!.id, status: 'Pending', paymentStatus: 'Unpaid', appointmentDate: { $gt: new Date() }, paymentLocked: { $ne: true }, $or: [{ reservationExpiresAt: { $gt: new Date() } }, { reservationExpiresAt: { $exists: false }, createdAt: { $gt: new Date(Date.now() - env.BOOKING_HOLD_MINUTES * 60000) } }] }, { paymentLocked: true }, { new: true, session });
    if (!appt) throw new HttpError(409, 'Appointment cannot be paid or payment already started');
    if (appt.amount <= 0) throw new HttpError(400, 'Gateway requires a positive amount');
    [payment] = await Payment.create([{ transactionId: `CS${randomBytes(12).toString('hex')}`, bookingReference: appt.bookingReference, appointment: appt._id, patient: appt.patient, amount: appt.amount, bookingReferenceEchoRequired: true }], { session });
  }); } finally { await session.endSession(); }
  const form = new URLSearchParams({ store_id: c.store, store_passwd: c.password, total_amount: String(payment.amount), currency: 'BDT', tran_id: payment.transactionId, value_a: payment.bookingReference, success_url: `${c.base}/api/payments/success`, fail_url: `${c.base}/api/payments/fail`, cancel_url: `${c.base}/api/payments/cancel`, ipn_url: `${c.base}/api/payments/ipn`, shipping_method: 'NO', product_name: 'Medical consultation', product_category: 'Service', product_profile: 'general', cus_name: String(user.name), cus_email: String(user.email), cus_add1: 'Not provided', cus_city: 'Not provided', cus_country: 'Bangladesh', cus_phone: String(user.phone || 'Not provided') });
  let response: any;
  let failure: 'network' | 'http_error' | 'invalid_json' | 'rejected' | 'invalid_response' | 'invalid_url' = 'network';
  try {
    const remote = await gatewayFetch(`${gatewayHost()}/gwprocess/v4/api.php`, { method: 'POST', body: form, signal: AbortSignal.timeout(10000) });
    failure = 'http_error';
    if (!remote.ok) throw new Error('Gateway unavailable');
    failure = 'invalid_json';
    response = await remote.json();
    const kind = paymentGatewayResponseKind(response);
    if (kind !== 'ok') { failure = kind; throw new Error('Invalid gateway response'); }
  } catch {
    // Do not log response bodies, URLs, credentials, personal data, or error objects.
    console.error(`Payment initialization failed (category: ${failure})`);
    throw new HttpError(502, 'Payment initialization uncertain; contact support for reconciliation');
  }
  await Payment.updateOne({ _id: payment._id, status: 'Unpaid' }, { gatewayState: 'initiated', gatewayUrl: response.GatewayPageURL });
  return ok(res, { transactionId: payment.transactionId, gatewayUrl: response.GatewayPageURL }, 'Payment initialized');
}));
paymentRoutes.get('/mine', authorize('User'), asyncHandler(async (req, res) => ok(res, await Payment.find({ patient: req.identity!.id }).sort({ createdAt: -1 }).limit(200))));
// Invoice data is derived from the verified payment and booking, never from browser-supplied details.
paymentRoutes.get('/:id/invoice', authorize('User', 'Admin'), asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const paymentId = id.parse(req.params.id);
  const filter: Record<string, unknown> = { _id: paymentId, status: 'Paid', gatewayState: 'verified' };
  if (req.identity!.role === 'User') filter.patient = req.identity!.id;
  const payment = await Payment.findOne(filter);
  if (!payment) throw new HttpError(404, 'Verified payment not found');
  const appointment = await Appointment.findOne({ _id: payment.appointment, patient: payment.patient, bookingReference: payment.bookingReference, paymentStatus: 'Paid' });
  if (!appointment || !payment.paidAt || payment.currency !== 'BDT' || !Number.isFinite(payment.amount) || payment.amount !== appointment.amount) throw new HttpError(409, 'Invoice requires payment reconciliation');
  const [patient, doctor, refund] = await Promise.all([
    User.findById(payment.patient).select('name email'),
    Doctor.findById(appointment.doctor).select('professionalName registrationNumber department').populate('department', 'name'),
    Refund.findOne({ payment: payment._id }).select('amount status refundedAt'),
  ]);
  if (!patient || !doctor) throw new HttpError(409, 'Invoice details unavailable');
  return ok(res, {
    bookingReference: payment.bookingReference,
    patient: { name: patient.name, email: patient.email },
    doctor: { name: doctor.professionalName, registrationNumber: doctor.registrationNumber, department: doctor.department },
    appointment: { date: appointment.appointmentDate, mode: appointment.mode, status: appointment.status },
    fee: { consultation: payment.amount, total: payment.amount, currency: payment.currency },
    payment: { transactionId: payment.transactionId, status: payment.status, paidAt: payment.paidAt },
    refund: refund ? { amount: refund.amount, status: refund.status, refundedAt: refund.refundedAt } : null,
  });
}));
paymentRoutes.get('/:id/receipt', authorize('User'), asyncHandler(async (req, res) => {
  const payment = await Payment.findOne({ _id: id.parse(req.params.id), patient: req.identity!.id, status: 'Paid' });
  if (!payment) throw new HttpError(404, 'Paid receipt not found');
  const refund = await Refund.findOne({ payment: payment._id }).select('amount status refundedAt createdAt');
  return ok(res, { payment, refund });
}));

paymentRoutes.post('/reconcile', authorize('Admin'), asyncHandler(async (req, res) => {
  const { transactionId } = z.object({ transactionId: z.string().regex(/^[a-zA-Z0-9-]{20,40}$/) }).strict().parse(req.body);
  return ok(res, await reconcilePayment(transactionId), 'Gateway status checked');
}));
