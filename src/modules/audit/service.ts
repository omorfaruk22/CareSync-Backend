import { Request } from 'express';
import { Types } from 'mongoose';
import { AuditEvent } from '../../models/AuditEvent';
type AuditAction = 'symptoms.read' | 'history.read' | 'prescription.read' | 'notes.download';
export async function auditRead(req: Request, patient: string | Types.ObjectId, action: AuditAction, resource?: string | Types.ObjectId) {
  const identity = req.identity!;
  if (identity.role !== 'User' && identity.role !== 'Operator' && identity.role !== 'Admin') throw new Error('Invalid audit actor role');
  await AuditEvent.create({ actor: new Types.ObjectId(identity.id), actorRole: identity.role,
    patient: new Types.ObjectId(patient), action, ...(resource ? { resource: new Types.ObjectId(resource) } : {}) });
}
