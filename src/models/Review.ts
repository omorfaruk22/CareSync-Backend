import { Schema, model } from 'mongoose';
const schema = new Schema({ patient: { type: Schema.Types.ObjectId, ref: 'User', required: true }, doctor: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true, index: true }, appointment: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true, unique: true }, rating: { type: Number, min: 1, max: 5, required: true }, feedback: { type: String, required: true, maxlength: 3000 } }, { timestamps: true });
export const Review = model('Review', schema);
