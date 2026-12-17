import { Schema, model } from 'mongoose';
const schema = new Schema({
  transactionId: { type: String, required: true, unique: true }, bookingReference: { type: String, required: true },
  appointment: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true, unique: true },
  patient: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  amount: { type: Number, required: true }, currency: { type: String, default: 'BDT' }, gateway: { type: String, default: 'SSLCommerz' },
  status: { type: String, enum: ['Paid','Unpaid'], default: 'Unpaid' },
  gatewayState: { type: String, enum: ['initializing','initiated','failed','cancelled','verified'], default: 'initializing' },
  gatewayUrl: { type: String, select: false }, validationId: { type: String, select: false }, paidAt: Date,
}, { timestamps: true });
export const Payment = model('Payment', schema);
