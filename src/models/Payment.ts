import { Schema, model } from 'mongoose';
const schema = new Schema({
  transactionId: { type: String, required: true, unique: true }, bookingReference: { type: String, required: true },
  appointment: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true },
  patient: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  amount: { type: Number, required: true }, currency: { type: String, default: 'BDT' }, gateway: { type: String, default: 'SSLCommerz' },
  active: { type: Boolean, default: true, required: true },
  bookingReferenceEchoRequired: { type: Boolean, default: false, select: false },
  status: { type: String, enum: ['Paid','Unpaid'], default: 'Unpaid' },
  gatewayState: { type: String, enum: ['initializing','initiated','failed','cancelled','verified'], default: 'initializing' },
  bankTransactionId: { type: String, select: false },
  gatewayUrl: { type: String, select: false }, validationId: { type: String, select: false }, paidAt: Date,
}, { timestamps: true });
schema.index({ appointment: 1 }, { unique: true, partialFilterExpression: { active: true }, name: 'one_active_payment_per_appointment' });
export const Payment = model('Payment', schema);
