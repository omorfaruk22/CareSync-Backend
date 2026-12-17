import { Schema, model } from 'mongoose';
const schema = new Schema({ patient: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true }, symptoms: { type: String, required: true, maxlength: 5000 }, recordedAt: { type: Date, default: Date.now } }, { timestamps: true });
export const SymptomLog = model('SymptomLog', schema);
