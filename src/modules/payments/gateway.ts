import mongoose from 'mongoose';
import { Appointment } from '../../models/Appointment';
import { Payment } from '../../models/Payment';
import { HttpError } from '../../utils/http';

export const gatewayHost = () => process.env.SSLCOMMERZ_IS_LIVE === 'true' ? 'https://securepay.sslcommerz.com' : 'https://sandbox.sslcommerz.com';
export function gatewayConfig() {
  const store = process.env.SSLCOMMERZ_STORE_ID, password = process.env.SSLCOMMERZ_STORE_PASSWORD, base = process.env.API_BASE_URL;
  if (!store || !password || !base) throw new HttpError(503, 'Payment gateway is not configured');
  let url: URL;
  try { url = new URL(base); } catch { throw new HttpError(503, 'Invalid payment callback base'); }
  if (url.protocol !== 'https:' && process.env.NODE_ENV === 'production') throw new HttpError(503, 'HTTPS callback base required');
  return { store, password, base: url.origin };
}
// Payment credentials must never be forwarded to a redirect destination.
export function gatewayFetch(url: string, options: RequestInit = {}) {
  return fetch(url, { ...options, redirect: 'error' });
}
export async function providerGet(path: string, params: URLSearchParams): Promise<any> {
  try {
    const response = await gatewayFetch(`${gatewayHost()}${path}?${params}`, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('Gateway unavailable');
    return await response.json();
  } catch { throw new HttpError(502, 'Payment verification unavailable; retry later'); }
}
export async function verifyPayment(valId: string) {
  const c = gatewayConfig();
  const data = await providerGet('/validator/api/validationserverAPI.php', new URLSearchParams({ val_id: valId, store_id: c.store, store_passwd: c.password, format: 'json', v: '1' }));
  if (!['VALID', 'VALIDATED'].includes(data?.status) || typeof data.tran_id !== 'string' || data.currency_type !== 'BDT' || data.val_id !== valId) throw new HttpError(400, 'Gateway did not validate payment');
  // Risky gateway results require manual review and must not confirm a booking.
  if (data.risk_level === '1' || data.risk_level === 1) throw new HttpError(409, 'Payment requires manual risk review');
  const session = await mongoose.startSession(); let result: { transactionId: string; status: string } | undefined;
  try { await session.withTransaction(async () => {
    const payment = await Payment.findOne({ transactionId: data.tran_id }).select('+bankTransactionId +bookingReferenceEchoRequired').session(session);
    if (!payment || payment.currency !== 'BDT' || (payment.bookingReferenceEchoRequired && data.value_a !== payment.bookingReference) || (data.value_a && data.value_a !== payment.bookingReference) || !/^\d+(?:\.\d{1,2})?$/.test(String(data.amount)) || Math.round(Number(data.amount) * 100) !== Math.round(payment.amount * 100)) throw new HttpError(400, 'Payment details do not match');
    if (payment.status === 'Paid') { if (!payment.bankTransactionId && typeof data.bank_tran_id === 'string' && data.bank_tran_id.length <= 80) { payment.bankTransactionId = data.bank_tran_id; await payment.save({ session }); } result = { transactionId: payment.transactionId, status: 'Paid' }; return; }
    if (!payment.active) throw new HttpError(409, 'Payment requires manual reconciliation');
    const appointment = await Appointment.findOneAndUpdate({ _id: payment.appointment, patient: payment.patient, bookingReference: payment.bookingReference, amount: payment.amount, appointmentDate: { $gt: new Date() }, status: 'Pending', paymentStatus: 'Unpaid', paymentLocked: true }, { status: 'Confirmed', paymentStatus: 'Paid', paymentLocked: false }, { new: true, session });
    if (!appointment) throw new HttpError(409, 'Payment requires manual reconciliation');
    if (typeof data.bank_tran_id === 'string' && data.bank_tran_id.length <= 80) payment.bankTransactionId = data.bank_tran_id;
    payment.status = 'Paid'; payment.gatewayState = 'verified'; payment.validationId = valId; payment.paidAt = new Date(); await payment.save({ session });
    result = { transactionId: payment.transactionId, status: 'Paid' };
  }); } finally { await session.endSession(); }
  return result;
}
/** Query the gateway, not the browser, for a transaction's terminal state. Unknown states stay locked. */
export async function reconcilePayment(transactionId: string) {
  const payment = await Payment.findOne({ transactionId }).select('+validationId +bankTransactionId');
  if (!payment) throw new HttpError(404, 'Payment not found');
  if (payment.status === 'Paid') {
    if (!payment.bankTransactionId && payment.validationId) return verifyPayment(String(payment.validationId));
    return { transactionId, status: 'Paid' };
  }
  if (!payment.active) return { transactionId, status: payment.gatewayState };
  const c = gatewayConfig();
  const data = await providerGet('/validator/api/merchantTransIDvalidationAPI.php', new URLSearchParams({ tran_id: transactionId, store_id: c.store, store_passwd: c.password, format: 'json', v: '1' }));
  if (data?.APIConnect !== 'DONE' || !Array.isArray(data.element)) throw new HttpError(409, 'Gateway state is uncertain; reservation remains locked');
  const records = data.element.filter((entry: any) => entry?.tran_id === transactionId);
  // A success always wins over any older failed attempt returned by the provider.
  const valid = records.find((entry: any) => ['VALID', 'VALIDATED'].includes(entry.status) && typeof entry.val_id === 'string');
  if (valid) return verifyPayment(valid.val_id);
  if (records.length !== 1 || !['FAILED', 'CANCELLED', 'EXPIRED'].includes(records[0].status)) throw new HttpError(409, 'Gateway state is uncertain; reservation remains locked');
  const state = records[0].status === 'CANCELLED' ? 'cancelled' : 'failed';
  const session = await mongoose.startSession();
  try { await session.withTransaction(async () => {
    const updated = await Payment.findOneAndUpdate({ _id: payment._id, status: 'Unpaid', active: true }, { active: false, gatewayState: state }, { new: true, session });
    if (!updated) throw new HttpError(409, 'Payment changed during reconciliation');
    const appointment = await Appointment.findOneAndUpdate({ _id: updated.appointment, status: 'Pending', paymentStatus: 'Unpaid', paymentLocked: true }, { paymentLocked: false }, { session });
    if (!appointment) throw new HttpError(409, 'Appointment changed during reconciliation');
  }); } finally { await session.endSession(); }
  return { transactionId, status: state };
}
