import { Schema, model } from 'mongoose';
const schema = new Schema({ name: { type: String, required: true, trim: true, maxlength: 160 }, address: { type: String, required: true, maxlength: 500 }, contact: { type: String, default: '', maxlength: 300 }, description: { type: String, default: '', maxlength: 2000 }, active: { type: Boolean, default: true } }, { timestamps: true });
export const Clinic = model('Clinic', schema);
