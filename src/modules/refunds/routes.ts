import { randomBytes } from 'crypto';
import mongoose from 'mongoose';
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middlewares/auth';
import { Appointment } from '../../models/Appointment';
import { Payment } from '../../models/Payment';
import { Refund } from '../../models/Refund';
import { Slot } from '../../models/Slot';
import { gatewayConfig, providerGet } from '../payments/gateway';
import { asyncHandler, HttpError, ok } from '../../utils/http';
export const refundRoutes = Router();
refundRoutes.use(authenticate);
const id = z.string().regex(/^[a-f\d]{24}$/i);
refundRoutes.get('/mine', authorize('User'), asyncHandler(async (req, res) => ok(res, await Refund.find({ patient: req.identity!.id }).sort({ createdAt: -1 }).limit(200))));
refundRoutes.get('/', authorize('Admin'), asyncHandler(async (_req, res) => ok(res, await Refund.find().sort({ createdAt: -1 }).limit(200))));
refundRoutes.post('/', authorize('Admin'), asyncHandler(async (req, res) => {
  const { paymentId, reason } = z.object({ paymentId: id, reason: z.string().trim().min(1).max(200) }).strict().parse(req.body);
  const config = gatewayConfig();
  const session = await mongoose.startSession(); let item: any, bankId = '';
  try { await session.withTransaction(async () => {
    const payment = await Payment.findOne({ _id: paymentId, status: 'Paid' }).select('+bankTransactionId').session(session);
    if (!payment) throw new HttpError(404, 'Paid payment not found');
    if (!payment.bankTransactionId) throw new HttpError(409, 'Bank transaction ID unavailable; revalidate payment before refund');
    bankId = String(payment.bankTransactionId);
    const appt = await Appointment.findOneAndUpdate({ _id: payment.appointment, status: 'Confirmed', paymentStatus: 'Paid', refundState: { $nin: ['pending', 'refunded'] } }, { refundState: 'pending' }, { new: true, session });
    if (!appt) throw new HttpError(409, 'Only an eligible confirmed consultation can be refunded');
    [item] = await Refund.create([{ payment: payment._id, appointment: appt._id, patient: appt.patient, requestedBy: req.identity!.id, amount: payment.amount, reason, reference: `RF${randomBytes(12).toString('hex')}` }], { session });
  }); } finally { await session.endSession(); }
  let response: any;
  try {
    response = await providerGet('/validator/api/merchantTransIDvalidationAPI.php', new URLSearchParams({ store_id: config.store, store_passwd: config.password, refund_amount: item.amount.toFixed(2), refund_remarks: reason, bank_tran_id: bankId, refund_trans_id: item.reference, refe_id: item.reference, format: 'json', v: '1' }));
  } catch {
    // Do not retry a potentially accepted request; a duplicate could move money twice.
    await Refund.updateOne({ _id: item._id, status: 'initiating' }, { status: 'unknown' });
    throw new HttpError(502, 'Refund outcome unknown; contact gateway support before retrying');
  }
  const status = String(response?.status || '').toLowerCase();
  const accepted = response?.APIConnect === 'DONE' && response?.bank_tran_id === bankId && ['success', 'processing'].includes(status);
  const reference = typeof response?.refund_ref_id === 'string' && response.refund_ref_id.length <= 255 ? response.refund_ref_id : undefined;
  if (!accepted || !reference) {
    await Refund.updateOne({ _id: item._id, status: 'initiating' }, { status: 'unknown' });
    throw new HttpError(502, 'Refund outcome requires manual gateway review');
  }
  const saved = await Refund.findByIdAndUpdate(item._id, { status: 'processing', gatewayReference: reference }, { new: true });
  return ok(res, saved, 'Refund initiated; gateway settlement pending', 202);
}));
refundRoutes.post('/:id/sync', authorize('Admin'), asyncHandler(async (req, res) => {
  const item = await Refund.findById(id.parse(req.params.id)).select('+gatewayReference');
  if (!item) throw new HttpError(404, 'Refund not found');
  if (item.status === 'refunded') return ok(res, item, 'Refund already settled');
  if (!item.gatewayReference || item.status !== 'processing') throw new HttpError(409, 'Refund requires manual gateway review');
  const c = gatewayConfig();
  const data = await providerGet('/validator/api/merchantTransIDvalidationAPI.php', new URLSearchParams({ store_id: c.store, store_passwd: c.password, refund_ref_id: item.gatewayReference, format: 'json', v: '1' }));
  if (data?.APIConnect !== 'DONE' || data?.refund_ref_id !== item.gatewayReference) throw new HttpError(502, 'Gateway could not confirm refund status');
  const status = String(data.status || '').toLowerCase();
  if (status === 'processing') return ok(res, { id: item._id, status: 'processing' }, 'Refund remains in progress');
  if (status !== 'refunded') throw new HttpError(409, 'Refund status requires manual gateway review');
  const session = await mongoose.startSession();
  try { await session.withTransaction(async () => {
    const refund = await Refund.findOneAndUpdate({ _id: item._id, status: 'processing' }, { status: 'refunded', refundedAt: new Date() }, { new: true, session });
    if (!refund) { if (await Refund.exists({ _id: item._id, status: 'refunded' }).session(session)) return; throw new HttpError(409, 'Refund changed during settlement'); }
    const appointment = await Appointment.findOneAndUpdate({ _id: refund.appointment, status: 'Confirmed', refundState: 'pending' }, { status: 'Cancelled', refundState: 'refunded', cancellationReason: 'Consultation refunded', cancelledAt: new Date() }, { new: true, session });
    if (!appointment) throw new HttpError(409, 'Appointment requires manual refund reconciliation');
    const released = await Slot.updateOne({ _id: appointment.slot, status: 'reserved' }, { status: 'available' }, { session });
    if (released.modifiedCount !== 1) throw new HttpError(409, 'Slot requires manual refund reconciliation');
  }); } finally { await session.endSession(); }
  return ok(res, { id: item._id, status: 'refunded' }, 'Refund confirmed');
}));
