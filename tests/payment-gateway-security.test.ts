import { afterEach, describe, expect, it, vi } from 'vitest';
import { gatewayFetch, providerGet } from '../src/modules/payments/gateway';
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
describe('gateway network request safety', () => {
  it('never allows a caller to enable redirects for a request containing credentials', async () => {
    const f = vi.fn().mockResolvedValue({ ok: true }); vi.stubGlobal('fetch', f);
    await gatewayFetch('https://sandbox.sslcommerz.com/test', { method: 'POST', body: 'private', redirect: 'follow' });
    expect(f).toHaveBeenCalledWith('https://sandbox.sslcommerz.com/test', expect.objectContaining({ method: 'POST', redirect: 'error' }));
  });
  it('does not follow redirects while querying gateway verification', async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status: 'VALID' }) }); vi.stubGlobal('fetch', f);
    await providerGet('/validator/api/validationserverAPI.php', new URLSearchParams({ val_id: 'demo' }));
    expect(f).toHaveBeenCalledWith(expect.stringContaining('/validator/api/validationserverAPI.php?'), expect.objectContaining({ redirect: 'error' }));
  });
  it('maps a rejected redirect to a non-sensitive provider failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('private token')));
    await expect(providerGet('/validator/api/validationserverAPI.php', new URLSearchParams())).rejects.toMatchObject({ status: 502, message: 'Payment verification unavailable; retry later' });
  });
});
