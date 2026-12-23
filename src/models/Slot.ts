import { Schema, model } from 'mongoose';
const schema = new Schema({
  doctor: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true, index: true },
  clinic: { type: Schema.Types.ObjectId, ref: 'Clinic' },
  doctorName: { type: String, required: true },
  startAt: { type: Date, required: true }, endAt: { type: Date, required: true },
  fee: { type: Number, required: true, min: 0 },
  mode: { type: String, enum: ['In-Person', 'Online'], required: true },
  status: { type: String, enum: ['available', 'reserved'], default: 'available', required: true }
}, { timestamps: true });
schema.index({ doctor: 1, startAt: 1, endAt: 1 });
schema.index({ doctor: 1, status: 1, startAt: 1 });
export const Slot = model('Slot', schema);
