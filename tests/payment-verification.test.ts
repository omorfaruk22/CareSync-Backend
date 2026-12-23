import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { Appointment } from '../src/models/Appointment';
import { Payment } from '../src/models/Payment';
import { verifyPayment } from '../src/modules/payments/gateway';

const transactionId = 'CS012345678901234567890123';
const bookingReference = 'booking-reference';
const valid = { status: 'VALID', tran_id: transactionId, val_id: 'validation-id', currency_type: 'BDT', amount: '100.00', value_a: bookingReference, risk_level: '0' };
const payment = () => ({ _id: 'payment-id', appointment: 'appointment-id', patient: 'patient-id', transactionId, bookingReference, bookingReferenceEchoRequired: true, currency: 'BDT', amount: 100, status: 'Unpaid', active: true, save: vi.fn().mockResolvedValue(undefined) });
function mockGateway(data: unknown) { vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => data })); }
function mockSession(record: any) {
  const session = { withTransaction: async (fn: () => Promise<void>) => fn(), endSession: vi.fn() };
  vi.spyOn(mongoose, 'startSession').mockResolvedValue(session as never);
  vi.spyOn(Payment, 'findOne').mockReturnValue({ select: () => ({ session: vi.fn().mockResolvedValue(record) }) } as never);
  return session;
}
beforeEach(() => { process.env.SSLCOMMERZ_STORE_ID = 'test'; process.env.SSLCOMMERZ_STORE_PASSWORD = 'test'; process.env.API_BASE_URL = 'https://api.example.test'; });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); delete process.env.SSLCOMMERZ_STORE_ID; delete process.env.SSLCOMMERZ_STORE_PASSWORD; delete process.env.API_BASE_URL; });
describe('payment verification safety (mock provider and database)', () => {
  for (const [label, update] of [
    ['failed status', { status: 'FAILED' }], ['currency mismatch', { currency_type: 'USD' }],
    ['invalid validation ID', { val_id: 'other' }], ['missing transaction', { tran_id: null }],
  ] as const) {
    it(`rejects ${label} before changing records`, async () => {
      mockGateway({ ...valid, ...update }); const start = vi.spyOn(mongoose, 'startSession');
      await expect(verifyPayment('validation-id')).rejects.toMatchObject({ status: 400 });
      expect(start).not.toHaveBeenCalled();
    });
  }
  it('holds risk-flagged payments for manual review', async () => {
    mockGateway({ ...valid, risk_level: '1' }); const start = vi.spyOn(mongoose, 'startSession');
    await expect(verifyPayment('validation-id')).rejects.toMatchObject({ status: 409 }); expect(start).not.toHaveBeenCalled();
  });
  for (const [label, update] of [['amount mismatch', { amount: '99.00' }], ['booking reference mismatch', { value_a: 'wrong' }], ['missing booking reference on new payment', { value_a: '' }]] as const) {
    it(`rejects ${label} without confirming`, async () => {
      mockGateway({ ...valid, ...update }); mockSession(payment()); const updateAppointment = vi.spyOn(Appointment, 'findOneAndUpdate');
      await expect(verifyPayment('validation-id')).rejects.toMatchObject({ status: 400 }); expect(updateAppointment).not.toHaveBeenCalled();
    });
  }
  it('confirms only the matching locked future booking after provider verification', async () => {
    mockGateway(valid); const record = payment(); mockSession(record);
    const update = vi.spyOn(Appointment, 'findOneAndUpdate').mockResolvedValue({ _id: 'appointment-id' } as never);
    await expect(verifyPayment('validation-id')).resolves.toEqual({ transactionId, status: 'Paid' });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ patient: record.patient, bookingReference, amount: 100, paymentLocked: true, appointmentDate: { $gt: expect.any(Date) } }), expect.anything(), expect.anything());
    expect(record.save).toHaveBeenCalledOnce();
  });
  it('keeps payment unconfirmed when appointment does not match or is past', async () => {
    mockGateway(valid); const record = payment(); mockSession(record);
    vi.spyOn(Appointment, 'findOneAndUpdate').mockResolvedValue(null as never);
    await expect(verifyPayment('validation-id')).rejects.toMatchObject({ status: 409 }); expect(record.save).not.toHaveBeenCalled();
  });
  it('handles a repeated valid callback without updating the appointment again', async () => {
    mockGateway(valid); const record = { ...payment(), status: 'Paid', bankTransactionId: 'bank-id' }; mockSession(record);
    const update = vi.spyOn(Appointment, 'findOneAndUpdate');
    await expect(verifyPayment('validation-id')).resolves.toEqual({ transactionId, status: 'Paid' }); expect(update).not.toHaveBeenCalled();
  });
  it('leaves records unchanged if gateway verification times out', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('timeout'))); const start = vi.spyOn(mongoose, 'startSession');
    await expect(verifyPayment('validation-id')).rejects.toMatchObject({ status: 502 }); expect(start).not.toHaveBeenCalled();
  });
});
