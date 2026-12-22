import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createProbeServer } from '../src/scripts/sandbox-probe-server';
describe('standalone hosting probe', () => {
  it('serves only a non-cacheable informational response', async () => {
    const server = createProbeServer();
    const res = await request(server).get('/');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.text).toContain('No payments are processed');
  });
});
