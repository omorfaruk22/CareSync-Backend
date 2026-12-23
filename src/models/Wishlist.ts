import { Schema, model } from 'mongoose';
const schema = new Schema({
  patient: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  doctor: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
}, { timestamps: true });
schema.index({ patient: 1, doctor: 1 }, { unique: true });
schema.index({ patient: 1, createdAt: -1 });
export const Wishlist = model('Wishlist', schema);
