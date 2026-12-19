import { Schema, model } from 'mongoose';
const schema = new Schema({
  patient: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  doctor: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true, index: true },
  slot: { type: Schema.Types.ObjectId, ref: 'Slot', required: true },
  clinic: { type: Schema.Types.ObjectId, ref: 'Clinic' },
  appointmentDate: { type: Date, required: true }, mode: { type: String, enum: ['Online','In-Person'], required: true },
  amount: { type: Number, required: true, min: 0 },
  paymentStatus: { type: String, enum: ['Paid','Unpaid'], default: 'Unpaid' },
  status: { type: String, enum: ['Pending','Confirmed','In-Progress','Completed','Cancelled'], default: 'Pending' },
  bookingReference: { type: String, required: true, unique: true },
  refundState: { type: String, enum: ['none', 'pending', 'refunded'], default: 'none' },
  shareHistory: { type: Boolean, default: false },
  reservationExpiresAt: { type: Date },
  paymentLocked: { type: Boolean, default: false },
  attended: { type: Boolean, default: false }, cancellationReason: { type: String, maxlength: 1000 }, cancelledAt: Date,
}, { timestamps: true });
schema.index({ status: 1, paymentLocked: 1, reservationExpiresAt: 1 });
// Exactly one live reservation per slot, regardless of concurrent writers.
schema.index({ slot: 1 }, { unique: true, partialFilterExpression: { status: { $in: ['Pending','Confirmed','In-Progress','Completed'] } } });
export const Appointment = model('Appointment', schema);
