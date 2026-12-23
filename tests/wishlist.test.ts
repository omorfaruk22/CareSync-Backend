import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
process.env.NODE_ENV = 'test'; process.env.MONGODB_URI = 'mongodb://localhost:27017/test';
process.env.JWT_SECRET = 'test-only-secret-at-least-32-characters'; process.env.CLIENT_URL = 'https://example.test';
let app: typeof import('../src/app').app;
let User: typeof import('../src/models/User').User;
let Doctor: typeof import('../src/models/Doctor').Doctor;
let Wishlist: typeof import('../src/models/Wishlist').Wishlist;
const id = '507f1f77bcf86cd799439011', doctorId = '507f1f77bcf86cd799439012';
const token = `Bearer ${jwt.sign({}, process.env.JWT_SECRET!, { subject: id })}`;
beforeAll(async () => { ({ app } = await import('../src/app')); ({ User } = await import('../src/models/User')); ({ Doctor } = await import('../src/models/Doctor')); ({ Wishlist } = await import('../src/models/Wishlist')); });
afterEach(() => vi.restoreAllMocks());
function auth(role: string) { vi.spyOn(User, 'findById').mockResolvedValue({ _id: id, role, status: 'active' } as never); }
describe('wishlist API', () => {
  it('requires patient identity', async () => {
    expect((await request(app).get('/api/wishlist')).status).toBe(401);
    auth('Operator'); expect((await request(app).post('/api/wishlist').set('Authorization', token).send({ doctorId })).status).toBe(403);
  });
  it('rejects malformed, unverified or client-supplied patient identifiers', async () => {
    auth('User'); const exists = vi.spyOn(Doctor, 'exists').mockResolvedValue(null as never);
    expect((await request(app).post('/api/wishlist').set('Authorization', token).send({ doctorId: 'bad' })).status).toBe(400);
    expect((await request(app).post('/api/wishlist').set('Authorization', token).send({ doctorId, patient: id })).status).toBe(400);
    expect((await request(app).post('/api/wishlist').set('Authorization', token).send({ doctorId })).status).toBe(404);
    expect(exists).toHaveBeenCalledWith({ _id: doctorId, verification: 'verified' });
  });
  it('uses session owner and an idempotent upsert for a verified doctor', async () => {
    auth('User'); vi.spyOn(Doctor, 'exists').mockResolvedValue({ _id: doctorId } as never);
    const upsert = vi.spyOn(Wishlist, 'findOneAndUpdate').mockResolvedValue({ doctor: doctorId } as never);
    expect((await request(app).post('/api/wishlist').set('Authorization', token).send({ doctorId })).status).toBe(200);
    expect(upsert).toHaveBeenCalledWith({ patient: id, doctor: doctorId }, { $setOnInsert: { patient: id, doctor: doctorId } }, expect.objectContaining({ upsert: true }));
  });
  it('removes only the caller’s saved doctor', async () => {
    auth('User'); const remove = vi.spyOn(Wishlist, 'deleteOne').mockResolvedValue({ deletedCount: 1 } as never);
    expect((await request(app).delete(`/api/wishlist/${doctorId}`).set('Authorization', token)).status).toBe(200);
    expect(remove).toHaveBeenCalledWith({ patient: id, doctor: doctorId });
    expect((await request(app).delete('/api/wishlist/bad').set('Authorization', token)).status).toBe(400);
  });
  it('lists only the session owner and retains an identifier for de-listed doctors', async () => {
    auth('User'); const chain: any = {}; chain.sort = vi.fn(() => chain); chain.skip = vi.fn(() => chain); chain.limit = vi.fn(() => chain); chain.lean = vi.fn().mockResolvedValue([{ doctor: doctorId, createdAt: new Date('2026-01-01') }]);
    const find = vi.spyOn(Wishlist, 'find').mockReturnValue(chain); vi.spyOn(Wishlist, 'countDocuments').mockResolvedValue(1 as never);
    const doctorChain: any = {}; doctorChain.select = vi.fn(() => doctorChain); doctorChain.populate = vi.fn(() => doctorChain); doctorChain.lean = vi.fn().mockResolvedValue([]);
    vi.spyOn(Doctor, 'find').mockReturnValue(doctorChain);
    const res = await request(app).get('/api/wishlist').set('Authorization', token);
    expect(res.status).toBe(200); expect(find).toHaveBeenCalledWith({ patient: id });
    expect(res.body.data.items).toEqual([expect.objectContaining({ doctorId, doctor: null })]); expect(res.headers['cache-control']).toContain('no-store');
  });
  it('enforces the patient-doctor unique index', () => {
    expect(Wishlist.schema.indexes()).toEqual(expect.arrayContaining([[{ patient: 1, doctor: 1 }, expect.objectContaining({ unique: true })]]));
  });
});
