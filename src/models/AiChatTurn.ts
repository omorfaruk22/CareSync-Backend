import { Schema, model } from 'mongoose';

// Each turn expires independently, 30 minutes after it was saved.
const schema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  turnId: { type: String, required: true, maxlength: 36 },
  question: { type: String, required: true, maxlength: 2000 },
  reply: { type: String, required: true, maxlength: 5000 },
  recommendedDepartment: { type: String, maxlength: 100 },
  expiresAt: { type: Date, required: true },
}, { timestamps: true });
schema.index({ user: 1, turnId: 1 }, { unique: true });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
schema.index({ user: 1, createdAt: 1 });
export const AiChatTurn = model('AiChatTurn', schema);
