import { Schema, model } from 'mongoose';
const schema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  professionalName: { type: String, required: true, trim: true, maxlength: 120 },
  department: { type: Schema.Types.ObjectId, ref: 'Department', required: true, index: true },
  qualifications: [{ type: String, maxlength: 200 }],
  registrationNumber: { type: String, required: true, maxlength: 100 },
  licenseDocuments: { type: [String], default: [], select: false },
  clinic: { type: Schema.Types.ObjectId, ref: 'Clinic' },
  location: { type: String, required: true, trim: true, maxlength: 200 },
  consultationFee: { type: Number, required: true, min: 0 },
  biography: { type: String, default: '', maxlength: 5000 },
  experience: { type: Number, default: 0, min: 0, max: 100 },
  verification: { type: String, enum: ['pending', 'verified', 'rejected'], default: 'pending', index: true },
  averageRating: { type: Number, default: 0, min: 0, max: 5 },
  scheduleVersion: { type: Number, default: 0, select: false },
  reviewCount: { type: Number, default: 0, min: 0 },
}, { timestamps: true });
schema.index({ verification: 1, department: 1, consultationFee: 1 });
export const Doctor = model('Doctor', schema);
