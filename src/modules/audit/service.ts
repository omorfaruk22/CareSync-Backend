import { Request } from 'express';
import { AuditEvent } from '../../models/AuditEvent';
export async function auditRead(req: Request, patient: unknown, action: string, resource?: unknown) {
  await AuditEvent.create({ actor: req.identity!.id, actorRole: req.identity!.role, patient, action, resource });
}
