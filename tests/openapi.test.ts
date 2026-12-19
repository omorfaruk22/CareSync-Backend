import { describe, expect, it } from 'vitest';
import SwaggerParser from '@apidevtools/swagger-parser';
import { readFileSync } from 'node:fs';
describe('API documentation', () => {
  it('is a valid OpenAPI specification with essential workflows', async () => {
    await expect(SwaggerParser.validate('docs/openapi.json')).resolves.toBeTruthy();
    const doc = JSON.parse(readFileSync('docs/openapi.json', 'utf8'));
    for (const path of ['/api/auth/register', '/api/appointments', '/api/slots', '/api/payments/success', '/api/analytics/operator', '/api/ai/triage', '/api/admin/users']) expect(doc.paths[path]).toBeTruthy();
    expect(doc.paths['/api/appointments'].post.requestBody).toBeTruthy();
  });
});
