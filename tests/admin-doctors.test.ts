import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://localhost:27017/test';
process.env.JWT_SECRET = 'test-only-secret-at-least-32-characters';
process.env.CLIENT_URL = 'https://example.test';
let app: typeof import('../src/app').app;
let User: typeof import('../src/models/User').User;
let Doctor: typeof import('../src/models/Doctor').Doctor;
let Department: typeof import('../src/models/Department').Department;
const id = '507f1f77bcf86cd799439011';
const operatorId = '507f1f77bcf86cd799439012';
const token = jwt.sign({}, process.env.JWT_SECRET!, { subject: id });
const body = { operatorId, professionalName: 'Test profile', department: id, qualifications: ['Test qualification'], registrationNumber: 'TEST-NOT-A-LICENSE', licenseDocuments: ['https://example.test/document'], location: 'Test', consultationFee: 100 };
const bearer = { Authorization: `Bearer ${token}` };
beforeAll(async () => { ({ app } = await import('../src/app')); ({ User } = await import('../src/models/User')); ({ Doctor } = await import('../src/models/Doctor')); ({ Department } = await import('../src/models/Department')); });
afterEach(() => vi.restoreAllMocks());
function auth(role: string) { vi.spyOn(User, 'findById').mockResolvedValue({ _id: id, role, status: 'active' } as never); }
function transaction() {
  const session = { withTransaction: async (fn: () => Promise<void>) => fn(), endSession: vi.fn() };
  vi.spyOn(mongoose, 'startSession').mockResolvedValue(session as never);
  return session;
}
function query(value: unknown) { return { session: vi.fn().mockResolvedValue(value) }; }
describe('admin doctor management', () => {
  it('requires admin access for every management operation', async () => {
    expect((await request(app).get('/api/admin/doctors')).status).toBe(401);
    auth('User');
    expect((await request(app).get('/api/admin/doctors').set(bearer)).status).toBe(403);
    expect((await request(app).post('/api/admin/doctors').set(bearer).send(body)).status).toBe(403);
    expect((await request(app).patch(`/api/admin/doctors/${id}`).set(bearer).send({ location: 'X' })).status).toBe(403);
    expect((await request(app).delete(`/api/admin/doctors/${id}`).set(bearer)).status).toBe(403);
  });
  it('creates a pending profile only for an existing active operator and active department', async () => {
    auth('Admin'); const session = transaction();
    const operator = vi.spyOn(User, 'findOneAndUpdate').mockResolvedValue({ _id: operatorId } as never);
    vi.spyOn(Department, 'exists').mockReturnValue(query({ _id: id }) as never);
    vi.spyOn(Doctor, 'exists').mockReturnValue(query(null) as never);
    const create = vi.spyOn(Doctor, 'create').mockResolvedValue([{ _id: id, verification: 'pending' }] as never);
    const res = await request(app).post('/api/admin/doctors').set(bearer).send(body);
    expect(res.status).toBe(201); expect(res.body.data.verification).toBe('pending');
    expect(operator).toHaveBeenCalledWith({ _id: operatorId, role: 'Operator', status: 'active' }, expect.anything(), expect.objectContaining({ session }));
    expect(create).toHaveBeenCalledWith([expect.objectContaining({ user: operatorId, verification: 'pending' })], { session });
    expect(session.endSession).toHaveBeenCalled();
  });
  it('allows admins to omit license URLs but keeps the application pending', async () => {
    auth('Admin'); transaction(); vi.spyOn(User, 'findOneAndUpdate').mockResolvedValue({ _id: operatorId } as never);
    vi.spyOn(Department, 'exists').mockReturnValue(query({ _id: id }) as never);
    vi.spyOn(Doctor, 'exists').mockReturnValue(query(null) as never);
    const create = vi.spyOn(Doctor, 'create').mockResolvedValue([{ _id: id, verification: 'pending' }] as never);
    const { licenseDocuments: _unused, ...withoutDocuments } = body;
    const res = await request(app).post('/api/admin/doctors').set(bearer).send(withoutDocuments);
    expect(res.status).toBe(201);
    expect(create).toHaveBeenCalledWith([expect.objectContaining({ verification: 'pending' })], expect.anything());
  });
  it('rejects unavailable operators and client-supplied verification', async () => {
    auth('Admin'); transaction();
    vi.spyOn(User, 'findOneAndUpdate').mockResolvedValue(null as never);
    const create = vi.spyOn(Doctor, 'create');
    expect((await request(app).post('/api/admin/doctors').set(bearer).send(body)).status).toBe(400);
    expect((await request(app).post('/api/admin/doctors').set(bearer).send({ ...body, verification: 'verified' })).status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });
  it('rejects an inactive department', async () => {
    auth('Admin'); transaction();
    vi.spyOn(User, 'findOneAndUpdate').mockResolvedValue({ _id: operatorId } as never);
    vi.spyOn(Department, 'exists').mockReturnValue(query(null) as never);
    const create = vi.spyOn(Doctor, 'create');
    expect((await request(app).post('/api/admin/doctors').set(bearer).send(body)).status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });
  it('rejects duplicate profiles', async () => {
    auth('Admin'); transaction();
    vi.spyOn(User, 'findOneAndUpdate').mockResolvedValue({ _id: operatorId } as never);
    vi.spyOn(Department, 'exists').mockReturnValue(query({ _id: id }) as never);
    vi.spyOn(Doctor, 'exists').mockReturnValue(query({ _id: id }) as never);
    const create = vi.spyOn(Doctor, 'create');
    expect((await request(app).post('/api/admin/doctors').set(bearer).send(body)).status).toBe(409);
    expect(create).not.toHaveBeenCalled();
  });
  it('requires review after a profile edit and rejects attempts to set verification', async () => {
    auth('Admin'); const update = vi.spyOn(Doctor, 'findByIdAndUpdate').mockResolvedValue({ _id: id, verification: 'pending' } as never);
    expect((await request(app).patch(`/api/admin/doctors/${id}`).set(bearer).send({ location: 'Bogura' })).status).toBe(200);
    expect(update).toHaveBeenCalledWith(id, { $set: { location: 'Bogura', verification: 'pending' } }, { new: true, runValidators: true });
    expect((await request(app).patch(`/api/admin/doctors/${id}`).set(bearer).send({ verification: 'verified' })).status).toBe(400);
    expect((await request(app).patch(`/api/admin/doctors/${id}`).set(bearer).send({})).status).toBe(400);
  });
  it('de-lists without deleting doctor or related records', async () => {
    auth('Admin'); const update = vi.spyOn(Doctor, 'findByIdAndUpdate').mockResolvedValue({ _id: id, verification: 'rejected' } as never);
    const res = await request(app).delete(`/api/admin/doctors/${id}`).set(bearer);
    expect(res.status).toBe(200);
    expect(update).toHaveBeenCalledWith(id, { $set: { verification: 'rejected' } }, { new: true, runValidators: true });
    expect((await request(app).delete('/api/admin/doctors/invalid').set(bearer)).status).toBe(400);
  });
  it('filters by a validated verification status on the server', async () => {
    auth('Admin'); const chain: any = {}; chain.populate = vi.fn(() => chain); chain.sort = vi.fn(() => chain); chain.skip = vi.fn(() => chain); chain.limit = vi.fn().mockResolvedValue([]);
    const find = vi.spyOn(Doctor, 'find').mockReturnValue(chain); const count = vi.spyOn(Doctor, 'countDocuments').mockResolvedValue(0 as never);
    expect((await request(app).get('/api/admin/doctors?status=pending').set(bearer)).status).toBe(200);
    expect(find).toHaveBeenCalledWith({ verification: 'pending' }); expect(count).toHaveBeenCalledWith({ verification: 'pending' });
    expect((await request(app).get('/api/admin/doctors?status=other').set(bearer)).status).toBe(400);
  });
  it('lists all statuses with bounded pagination', async () => {
    auth('Admin');
    const chain: any = {}; chain.populate = vi.fn(() => chain); chain.sort = vi.fn(() => chain); chain.skip = vi.fn(() => chain); chain.limit = vi.fn().mockResolvedValue([{ verification: 'rejected' }]);
    vi.spyOn(Doctor, 'find').mockReturnValue(chain); vi.spyOn(Doctor, 'countDocuments').mockResolvedValue(1 as never);
    const res = await request(app).get('/api/admin/doctors?page=1&limit=20').set(bearer);
    expect(res.status).toBe(200); expect(res.body.data.doctors[0].verification).toBe('rejected');
    expect((await request(app).get('/api/admin/doctors?limit=101').set(bearer)).status).toBe(400);
  });
});
