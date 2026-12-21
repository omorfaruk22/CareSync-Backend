import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://localhost:27017/test';
process.env.JWT_SECRET = 'test-only-secret-at-least-32-characters';
process.env.CLIENT_URL = 'https://caresync-health-fawn.vercel.app';
let app: typeof import('../src/app').app;
beforeAll(async () => { ({ app } = await import('../src/app')); });
describe('payment return URLs', () => {
  it('redirects failed payments to the frontend fail page', async () => {
    const res = await request(app).post('/api/payments/fail').type('form').send({});
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('https://caresync-health-fawn.vercel.app/payment/fail');
  });
  it('redirects cancellations to the frontend cancel page', async () => {
    const res = await request(app).post('/api/payments/cancel').type('form').send({});
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('https://caresync-health-fawn.vercel.app/payment/cancel');
  });
});
