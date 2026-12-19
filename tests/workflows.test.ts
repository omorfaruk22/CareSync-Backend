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
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); delete process.env.GEMINI_API_KEY; delete process.env.SSLCOMMERZ_STORE_ID; delete process.env.SSLCOMMERZ_STORE_PASSWORD; delete process.env.API_BASE_URL; });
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
  it('sends emergency guidance without requiring an AI provider', async () => {
    asRole('User');
    const response = await request(app).post('/api/ai/triage').set('Authorization', `Bearer ${token}`).send({ question: 'I have severe chest pain' });
    expect(response.status).toBe(200); expect(response.body.data.emergency).toBe(true);
    expect(response.body.data.guidance).toMatch(/emergency/i);
  });
  it('rejects a self-asserted clinic when applying as an operator', async () => {
    asRole('Operator');
    const body = { professionalName: 'Doctor', department: id, qualifications: ['MD'], registrationNumber: '123', licenseDocuments: ['https://example.com/license'], location: 'Dhaka', consultationFee: 500, clinic: id };
    const response = await request(app).post('/api/doctors').set('Authorization', `Bearer ${token}`).send(body);
    expect(response.status).toBe(400);
  });
  it('rejects a gateway response that is not validated', async () => {
    process.env.SSLCOMMERZ_STORE_ID = 'test'; process.env.SSLCOMMERZ_STORE_PASSWORD = 'test'; process.env.API_BASE_URL = 'https://api.example.test';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status: 'FAILED', val_id: 'fake', tran_id: 'fake', currency_type: 'BDT' }) }));
    const response = await request(app).post('/api/payments/success').send({ val_id: 'fake' });
    expect(response.status).toBe(400);
  });
  it('only permits administrators to reconcile payments', async () => {
    asRole('User');
    const response = await request(app).post('/api/payments/reconcile').set('Authorization', `Bearer ${token}`).send({ transactionId: '0a24e194-256d-4e18-aad4-23df451805ee' });
    expect(response.status).toBe(403);
  });

  it('does not allow patients to initiate refunds', async () => {
    asRole('User');
    const response = await request(app).post('/api/refunds').set('Authorization', `Bearer ${token}`).send({ paymentId: id, reason: 'test' });
    expect(response.status).toBe(403);
  });
  it('does not let operators access patient refund histories', async () => {
    asRole('Operator');
    const response = await request(app).get('/api/refunds/mine').set('Authorization', `Bearer ${token}`);
    expect(response.status).toBe(403);
  });

  it('prevents patients from viewing operator profiles and marking attendance', async () => {
    asRole('User');
    expect((await request(app).get('/api/doctors/me').set('Authorization', `Bearer ${token}`)).status).toBe(403);
    expect((await request(app).patch(`/api/appointments/${id}/attendance`).set('Authorization', `Bearer ${token}`).send({ attended: true })).status).toBe(403);
  });
  it('prevents operators from viewing all audit events', async () => {
    asRole('Operator');
    expect((await request(app).get('/api/audit').set('Authorization', `Bearer ${token}`)).status).toBe(403);
  });

});
