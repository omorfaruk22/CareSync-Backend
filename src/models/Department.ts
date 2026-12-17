import { Schema, model } from 'mongoose';
const schema = new Schema({ name: { type: String, required: true, trim: true, unique: true, maxlength: 100 }, description: { type: String, default: '', maxlength: 2000 }, active: { type: Boolean, default: true } }, { timestamps: true });
export const Department = model('Department', schema);
