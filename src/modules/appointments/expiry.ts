import mongoose from 'mongoose';
import { env } from '../../config/env';
import { Appointment } from '../../models/Appointment';
import { Slot } from '../../models/Slot';

/** Only unlocked unpaid holds can expire; uncertain gateway attempts remain locked for reconciliation. */
export async function expireUnpaidReservations(now = new Date(), limit = 100) {
  const expiry = { $or: [{ reservationExpiresAt: { $lte: now } }, { reservationExpiresAt: { $exists: false }, createdAt: { $lte: new Date(now.getTime() - env.BOOKING_HOLD_MINUTES * 60000) } }] };
  const candidates = await Appointment.find({ status: 'Pending', paymentStatus: 'Unpaid', paymentLocked: { $ne: true }, ...expiry }).select('_id').sort({ createdAt: 1 }).limit(limit).lean();
  let expired = 0;
  for (const candidate of candidates) {
    const session = await mongoose.startSession(); let changed = false;
    try { await session.withTransaction(async () => {
      changed = false;
      const appointment = await Appointment.findOneAndUpdate({ _id: candidate._id, status: 'Pending', paymentStatus: 'Unpaid', paymentLocked: { $ne: true }, ...expiry }, { status: 'Cancelled', cancelledAt: now, cancellationReason: 'Unpaid reservation expired' }, { new: true, session });
      if (!appointment) return;
      const released = await Slot.updateOne({ _id: appointment.slot, status: 'reserved' }, { status: 'available' }, { session });
      if (released.modifiedCount !== 1) throw new Error('Reserved slot is missing during expiry');
      changed = true;
    }); if (changed) expired++; } finally { await session.endSession(); }
  }
  return expired;
}
export function startExpiryWorker() {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try { await expireUnpaidReservations(); } catch (err) { console.error('Reservation expiry failed', err); } finally { running = false; }
  };
  void run();
  const timer = setInterval(() => { void run(); }, 60000);
  timer.unref();
  return () => clearInterval(timer);
}
