import { Schema, model } from 'mongoose';
const schema = new Schema({
  payment: { type: Schema.Types.ObjectId, ref: 'Payment', required: true, unique: true },
  appointment: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true },
  patient: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  amount: { type: Number, required: true, min: 0.01 },
  reference: { type: String, required: true, unique: true },
  gatewayReference: { type: String, select: false },
  reason: { type: String, required: true, maxlength: 200 },
  status: { type: String, enum: ['initiating', 'processing', 'refunded', 'failed', 'unknown'], default: 'initiating' },
  refundedAt: Date,
}, { timestamps: true });
export const Refund = model('Refund', schema);
