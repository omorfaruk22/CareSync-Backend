import { beforeAll, afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://localhost:27017/test';
process.env.JWT_SECRET = 'test-only-secret-at-least-32-characters';
process.env.CLIENT_URL = 'https://caresync-health.vercel.app';
let app: typeof import('../src/app').app;
let User: typeof import('../src/models/User').User;
beforeAll(async () => { ({ app } = await import('../src/app')); ({ User } = await import('../src/models/User')); });
afterEach(() => vi.restoreAllMocks());
const id = '507f1f77bcf86cd799439011';
const token = () => jwt.sign({}, process.env.JWT_SECRET!, { subject: id, expiresIn: '1h', algorithm: 'HS256' });
describe('security boundaries', () => {
  it('returns a health check', async () => { expect((await request(app).get('/health')).status).toBe(200); });
  it('rejects public admin registration', async () => {
    const response = await request(app).post('/api/auth/register').send({ name: 'Test', email: 'a@example.com', password: 'Password1', role: 'Admin' });
    expect(response.status).toBe(400);
  });
  it('rejects weak registration passwords', async () => {
    const response = await request(app).post('/api/auth/register').send({ name: 'Test', email: 'a@example.com', password: 'lowercase', role: 'User' });
    expect(response.status).toBe(400);
  });
  it('rejects missing and forged tokens', async () => {
    expect((await request(app).get('/api/admin/users')).status).toBe(401);
    expect((await request(app).get('/api/admin/users').set('Authorization', 'Bearer fake')).status).toBe(401);
  });
  it('rejects expired tokens', async () => {
    const expired = jwt.sign({}, process.env.JWT_SECRET!, { subject: id, expiresIn: -1 });
    expect((await request(app).get('/api/admin/users').set('Authorization', `Bearer ${expired}`)).status).toBe(401);
  });
  for (const role of ['User', 'Operator']) it(`rejects ${role} from admin routes`, async () => {
    vi.spyOn(User, 'findById').mockResolvedValue({ _id: id, role, status: 'active' } as never);
    expect((await request(app).get('/api/admin/users').set('Authorization', `Bearer ${token()}`)).status).toBe(403);
  });
  it('rejects a suspended user with a valid token', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue({ _id: id, role: 'Admin', status: 'suspended' } as never);
    expect((await request(app).get('/api/admin/users').set('Authorization', `Bearer ${token()}`)).status).toBe(401);
  });
  it('does not allow users to update their own role', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue({ _id: id, role: 'User', status: 'active' } as never);
    expect((await request(app).patch('/api/users/me').set('Authorization', `Bearer ${token()}`).send({ role: 'Admin' })).status).toBe(400);
  });
  it('rejects other users reading private profiles', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue({ _id: id, role: 'User', status: 'active' } as never);
    expect((await request(app).get('/api/users/507f1f77bcf86cd799439012').set('Authorization', `Bearer ${token()}`)).status).toBe(403);
  });
});
