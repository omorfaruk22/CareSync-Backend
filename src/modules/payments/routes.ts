import { Router } from 'express';
import mongoose from 'mongoose';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { Appointment } from '../../models/Appointment';
import { Payment } from '../../models/Payment';
import { User } from '../../models/User';
import { authenticate, authorize } from '../../middlewares/auth';
import { asyncHandler, HttpError, ok } from '../../utils/http';
export const paymentRoutes = Router();
const id = z.string().regex(/^[a-f\d]{24}$/i);
const isLive = () => process.env.SSLCOMMERZ_IS_LIVE === 'true';
const host = () => isLive() ? 'https://securepay.sslcommerz.com' : 'https://sandbox.sslcommerz.com';
function config() {
  const store = process.env.SSLCOMMERZ_STORE_ID, password = process.env.SSLCOMMERZ_STORE_PASSWORD, base = process.env.API_BASE_URL;
  if (!store || !password || !base) throw new HttpError(503, 'Payment gateway is not configured');
  const url = new URL(base); if (url.protocol !== 'https:' && process.env.NODE_ENV === 'production') throw new HttpError(503, 'HTTPS callback base required');
  return { store, password, base: url.origin };
}
// These provider callbacks are public; only gateway validation can authorize a paid transition.
paymentRoutes.post('/success', asyncHandler(async (req, res) => {
  const { val_id } = z.object({ val_id: z.string().min(1).max(255) }).passthrough().parse(req.body);
  const c = config();
  const params = new URLSearchParams({ val_id, store_id: c.store, store_passwd: c.password, format: 'json', v: '1' });
  let data: any;
  try {
    const response = await fetch(`${host()}/validator/api/validationserverAPI.php?${params}`, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('Gateway unavailable'); data = await response.json();
  } catch { throw new HttpError(502, 'Payment verification unavailable; retry callback'); }
  if (!['VALID','VALIDATED'].includes(data.status) || typeof data.tran_id !== 'string' || data.currency_type !== 'BDT' || data.val_id !== val_id) throw new HttpError(400, 'Gateway did not validate payment');
  const session = await mongoose.startSession(); let result: unknown;
  try { await session.withTransaction(async () => {
    const payment = await Payment.findOne({ transactionId: data.tran_id }).session(session);
    if (!payment || !Number.isFinite(Number(data.amount)) || Math.round(Number(data.amount) * 100) !== Math.round(payment.amount * 100)) throw new HttpError(400, 'Payment details do not match');
    if (payment.status === 'Paid') { result = { transactionId: payment.transactionId, status: 'Paid' }; return; }
    const appointment = await Appointment.findOneAndUpdate({ _id: payment.appointment, status: 'Pending', paymentStatus: 'Unpaid', paymentLocked: true }, { status: 'Confirmed', paymentStatus: 'Paid', paymentLocked: false }, { new: true, session });
    if (!appointment) throw new HttpError(409, 'Payment requires manual reconciliation');
    payment.status = 'Paid'; payment.gatewayState = 'verified'; payment.validationId = val_id; payment.paidAt = new Date(); await payment.save({ session });
    result = { transactionId: payment.transactionId, status: 'Paid' };
  }); } finally { await session.endSession(); }
  return ok(res, result, 'Payment verified');
}));
// Failure callbacks are not proof of the final gateway state. Keep the reservation locked
// until an administrator reconciles it; never release a slot based on an unverified callback.
for (const route of ['/fail','/cancel']) paymentRoutes.post(route, asyncHandler(async (_req, res) => ok(res, null, 'Payment not confirmed; contact support for reconciliation')));
paymentRoutes.use(authenticate);
paymentRoutes.post('/initialize', authorize('User'), asyncHandler(async (req, res) => {
  const { appointmentId } = z.object({ appointmentId: id }).strict().parse(req.body); const c = config();
  const user = await User.findById(req.identity!.id); if (!user) throw new HttpError(401, 'Account unavailable');
  const session = await mongoose.startSession(); let payment: any;
  try { await session.withTransaction(async () => {
    const appt = await Appointment.findOneAndUpdate({ _id: appointmentId, patient: req.identity!.id, status: 'Pending', paymentStatus: 'Unpaid', paymentLocked: { $ne: true } }, { paymentLocked: true }, { new: true, session });
    if (!appt) throw new HttpError(409, 'Appointment cannot be paid or payment already started');
    if (appt.amount <= 0) throw new HttpError(400, 'Gateway requires a positive amount');
    [payment] = await Payment.create([{ transactionId: randomUUID(), bookingReference: appt.bookingReference, appointment: appt._id, patient: appt.patient, amount: appt.amount }], { session });
  }); } finally { await session.endSession(); }
  const form = new URLSearchParams({ store_id: c.store, store_passwd: c.password, total_amount: String(payment.amount), currency: 'BDT', tran_id: payment.transactionId, success_url: `${c.base}/api/payments/success`, fail_url: `${c.base}/api/payments/fail`, cancel_url: `${c.base}/api/payments/cancel`, shipping_method: 'NO', product_name: 'Medical consultation', product_category: 'Service', product_profile: 'general', cus_name: String(user.name), cus_email: String(user.email), cus_add1: 'Not provided', cus_city: 'Not provided', cus_country: 'Bangladesh', cus_phone: String(user.phone || 'Not provided') });
  let response: any;
  try {
    const remote = await fetch(`${host()}/gwprocess/v4/api.php`, { method: 'POST', body: form, signal: AbortSignal.timeout(10000) });
    if (!remote.ok) throw new Error('Gateway unavailable'); response = await remote.json();
    const link = new URL(response.GatewayPageURL);
    if (response.status !== 'SUCCESS' || link.protocol !== 'https:' || !(link.hostname === 'sslcommerz.com' || link.hostname.endsWith('.sslcommerz.com'))) throw new Error('Invalid gateway response');
  } catch { throw new HttpError(502, 'Payment initialization uncertain; contact support for reconciliation'); }
  await Payment.updateOne({ _id: payment._id, status: 'Unpaid' }, { gatewayState: 'initiated', gatewayUrl: response.GatewayPageURL });
  return ok(res, { transactionId: payment.transactionId, gatewayUrl: response.GatewayPageURL }, 'Payment initialized');
}));
paymentRoutes.get('/mine', authorize('User'), asyncHandler(async (req, res) => ok(res, await Payment.find({ patient: req.identity!.id }).sort({ createdAt: -1 }).limit(200))));
paymentRoutes.get('/:id/receipt', authorize('User'), asyncHandler(async (req, res) => {
  const payment = await Payment.findOne({ _id: id.parse(req.params.id), patient: req.identity!.id, status: 'Paid' });
  if (!payment) throw new HttpError(404, 'Paid receipt not found'); return ok(res, payment);
}));
