import { Schema, model } from 'mongoose';
// Audit metadata only: never put notes, symptoms, tokens or payment details here.
const schema = new Schema({
  actor: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  patient: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  actorRole: { type: String, enum: ['User', 'Operator', 'Admin'], required: true },
  action: { type: String, enum: ['symptoms.read', 'history.read', 'prescription.read', 'notes.download'], required: true },
  resource: { type: Schema.Types.ObjectId },
}, { timestamps: { createdAt: true, updatedAt: false } });
schema.index({ patient: 1, createdAt: -1 });
export const AuditEvent = model('AuditEvent', schema);
