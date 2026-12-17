import { Schema, model } from 'mongoose';
const schema = new Schema({ name: { type: String, required: true, maxlength: 120 }, email: { type: String, required: true, maxlength: 254 }, subject: { type: String, required: true, maxlength: 200 }, message: { type: String, required: true, maxlength: 5000 }, status: { type: String, enum: ['open','in-progress','closed'], default: 'open' } }, { timestamps: true });
export const Ticket = model('Ticket', schema);
