import { describe, expect, it, vi, afterEach } from 'vitest';
import { Types } from 'mongoose';
import type { Request } from 'express';
import { AuditEvent } from '../src/models/AuditEvent';
import { auditRead } from '../src/modules/audit/service';
const actor = '507f1f77bcf86cd799439011';
const patient = '507f1f77bcf86cd799439012';
const resource = '507f1f77bcf86cd799439013';
afterEach(() => vi.restoreAllMocks());
describe('audit metadata', () => {
  it('records valid object identifiers and no clinical content', async () => {
    const create = vi.spyOn(AuditEvent, 'create').mockResolvedValue({} as never);
    await auditRead({ identity: { id: actor, role: 'Operator' } } as Request, new Types.ObjectId(patient), 'notes.download', resource);
    const doc = create.mock.calls[0][0] as unknown as Record<string, unknown>;
    expect(String(doc.actor)).toBe(actor);
    expect(String(doc.patient)).toBe(patient);
    expect(String(doc.resource)).toBe(resource);
    expect(doc.actorRole).toBe('Operator');
    expect(doc.action).toBe('notes.download');
    expect(Object.keys(doc).sort()).toEqual(['action', 'actor', 'actorRole', 'patient', 'resource']);
  });
  it('rejects an invalid actor role without writing', async () => {
    const create = vi.spyOn(AuditEvent, 'create');
    await expect(auditRead({ identity: { id: actor, role: 'Other' } } as Request, patient, 'history.read')).rejects.toThrow('Invalid audit actor role');
    expect(create).not.toHaveBeenCalled();
  });
});
