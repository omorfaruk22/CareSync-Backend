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
afterEach(() => { vi.restoreAllMocks(); delete process.env.GEMINI_API_KEY; delete process.env.SSLCOMMERZ_STORE_ID; delete process.env.SSLCOMMERZ_STORE_PASSWORD; delete process.env.API_BASE_URL; });
const id = '507f1f77bcf86cd799439011';
const token = jwt.sign({}, process.env.JWT_SECRET!, { subject: id, expiresIn: '1h', algorithm: 'HS256' });
function asRole(role: string) { vi.spyOn(User, 'findById').mockResolvedValue({ _id: id, role, status: 'active' } as never); }
describe('workflow access and gateway boundaries', () => {
  for (const path of ['/api/appointments/mine', '/api/appointments/queue', '/api/slots/available', '/api/analytics/operator', '/api/records/symptoms/me', '/api/prescriptions/mine', '/api/payments/mine']) {
    it(`${path} requires a token`, async () => expect((await request(app).get(path)).status).toBe(401));
  }
  it('does not let a patient create slots', async () => { asRole('User'); expect((await request(app).post('/api/slots').set('Authorization', `Bearer ${token}`).send({})).status).toBe(403); });
  it('does not let an operator book a patient appointment', async () => { asRole('Operator'); expect((await request(app).post('/api/appointments').set('Authorization', `Bearer ${token}`).send({})).status).toBe(403); });
  it('rejects malformed booking input before database access', async () => { asRole('User'); expect((await request(app).post('/api/appointments').set('Authorization', `Bearer ${token}`).send({ slotId: 'bad', doctorId: 'bad' })).status).toBe(400); });
  it('does not accept a success callback without validation id', async () => { expect((await request(app).post('/api/payments/success').send({ tran_id: 'fake' })).status).toBe(400); });
  it('cannot initialize payments without gateway config', async () => { asRole('User'); expect((await request(app).post('/api/payments/initialize').set('Authorization', `Bearer ${token}`).send({ appointmentId: id })).status).toBe(503); });
  it('fails closed when AI has no credentials', async () => { asRole('User'); expect((await request(app).post('/api/ai/triage').set('Authorization', `Bearer ${token}`).send({ question: 'I feel unwell' })).status).toBe(503); });
});
