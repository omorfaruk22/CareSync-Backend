import { beforeAll, afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://localhost:27017/test';
process.env.JWT_SECRET = 'test-only-secret-at-least-32-characters';
process.env.CLIENT_URL = 'https://example.test';
let app: typeof import('../src/app').app;
let User: typeof import('../src/models/User').User;
let AiChatTurn: typeof import('../src/models/AiChatTurn').AiChatTurn;
const id = '507f1f77bcf86cd799439011';
const token = jwt.sign({}, process.env.JWT_SECRET!, { subject: id });
beforeAll(async () => { ({ app } = await import('../src/app')); ({ User } = await import('../src/models/User')); ({ AiChatTurn } = await import('../src/models/AiChatTurn')); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });
function auth(role = 'User') { vi.spyOn(User, 'findById').mockResolvedValue({ _id: id, role, status: 'active' } as never); }
const turn = { turnId: '0a24e194-256d-4e18-aad4-23df451805ee', question: 'test question', reply: 'test response' };
describe('private expiring AI chat history', () => {
  it('requires a patient session', async () => {
    expect((await request(app).get('/api/ai/history')).status).toBe(401);
    auth('Admin'); expect((await request(app).get('/api/ai/history').set('Authorization', `Bearer ${token}`)).status).toBe(403);
  });
  it('saves under session identity and uses a server-controlled 30 minute lifetime', async () => {
    auth(); const update = vi.spyOn(AiChatTurn, 'updateOne').mockResolvedValue({} as never);
    const before = Date.now(); const res = await request(app).post('/api/ai/history').set('Authorization', `Bearer ${token}`).send(turn);
    const after = Date.now(); expect(res.status).toBe(200); expect(res.headers['cache-control']).toBe('no-store');
    const [filter, updateDoc, options] = update.mock.calls[0] as any[];
    expect(filter).toEqual({ user: id, turnId: turn.turnId }); expect(options.upsert).toBe(true);
    expect(updateDoc.$setOnInsert.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 1800000);
    expect(updateDoc.$setOnInsert.expiresAt.getTime()).toBeLessThanOrEqual(after + 1800000);
    expect(updateDoc.$setOnInsert.user).toBe(id);
  });
  it('rejects client-supplied ownership or expiry', async () => {
    auth(); const spy = vi.spyOn(AiChatTurn, 'updateOne');
    const res = await request(app).post('/api/ai/history').set('Authorization', `Bearer ${token}`).send({ ...turn, user: id, expiresAt: '2099-01-01' });
    expect(res.status).toBe(400); expect(spy).not.toHaveBeenCalled();
  });
  it('reads only this patient’s unexpired turns', async () => {
    auth();
    const lean = vi.fn().mockResolvedValue([]);
    const chain = { sort: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), lean };
    const find = vi.spyOn(AiChatTurn, 'find').mockReturnValue(chain as never);
    const start = Date.now();
    const res = await request(app).get('/api/ai/history').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    const filter = find.mock.calls[0][0] as any;
    expect(filter.user).toBe(id); expect(filter.expiresAt.$gt.getTime()).toBeGreaterThanOrEqual(start);
    expect(chain.limit).toHaveBeenCalledWith(100); expect(res.body.data).toEqual([]);
  });
  it('deletes only the requesting patient history', async () => {
    auth(); const spy = vi.spyOn(AiChatTurn, 'deleteMany').mockResolvedValue({ deletedCount: 1 } as never);
    const res = await request(app).delete('/api/ai/history').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200); expect(spy).toHaveBeenCalledWith({ user: id });
  });
  it('creates a TTL index for background removal', () => {
    expect(AiChatTurn.schema.indexes()).toContainEqual([{ expiresAt: 1 }, expect.objectContaining({ expireAfterSeconds: 0 })]);
  });
});
