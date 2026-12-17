import { Schema, model } from 'mongoose';

const userSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, trim: true, lowercase: true, unique: true, maxlength: 254 },
  passwordHash: { type: String, select: false },
  role: { type: String, enum: ['Admin', 'Operator', 'User'], default: 'User', required: true },
  avatar: { type: String, default: '' },
  bio: { type: String, default: '', maxlength: 3000 },
  phone: { type: String, default: '', maxlength: 40 },
  status: { type: String, enum: ['active', 'suspended'], default: 'active' },
  googleId: { type: String, unique: true, sparse: true, select: false },
}, { timestamps: true, toJSON: { transform: (_doc, ret) => { delete ret.passwordHash; delete ret.googleId; delete (ret as any).__v; return ret; } } });
export const User = model('User', userSchema);
