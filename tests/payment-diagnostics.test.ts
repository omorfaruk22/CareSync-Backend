import { describe, expect, it } from 'vitest';
import { paymentGatewayResponseKind } from '../src/modules/payments/diagnostics';
describe('gateway response validation', () => {
  it('accepts only HTTPS SSLCommerz domains', () => {
    expect(paymentGatewayResponseKind({ status: 'SUCCESS', GatewayPageURL: 'https://sandbox.sslcommerz.com/path' })).toBe('ok');
    expect(paymentGatewayResponseKind({ status: 'SUCCESS', GatewayPageURL: 'http://sandbox.sslcommerz.com/path' })).toBe('invalid_url');
    expect(paymentGatewayResponseKind({ status: 'SUCCESS', GatewayPageURL: 'https://sslcommerz.com.evil.example/' })).toBe('invalid_url');
  });
  it('returns fixed categories rather than provider messages or secrets', () => {
    expect(paymentGatewayResponseKind({ status: 'FAILED', failedreason: 'secret' })).toBe('rejected');
    expect(paymentGatewayResponseKind({ status: 'SUCCESS', GatewayPageURL: 'secret' })).toBe('invalid_url');
    expect(paymentGatewayResponseKind(null)).toBe('invalid_response');
  });
});
