import { describe, expect, it } from 'vitest';
import { providerFailureStatus } from '../src/modules/ai/diagnostics';
describe('safe AI provider diagnostics', () => {
  it('reports a known provider status only', () => {
    expect(providerFailureStatus({ status: 429, message: 'private symptom and api key' })).toBe('429');
    expect(providerFailureStatus({ status: 403 })).toBe('403');
  });
  it('never returns arbitrary strings or unexpected numeric values', () => {
    expect(providerFailureStatus({ status: 'secret' })).toBe('unknown');
    expect(providerFailureStatus({ status: 123456 })).toBe('unknown');
    expect(providerFailureStatus(new Error('secret'))).toBe('unknown');
    expect(providerFailureStatus(null)).toBe('unknown');
  });
});
