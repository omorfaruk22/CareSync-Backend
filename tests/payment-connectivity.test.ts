import { afterEach, describe, expect, it, vi } from 'vitest';
import { paymentNetworkErrorCode } from '../src/modules/payments/diagnostics';
import { probeSandboxConnectivity } from '../src/modules/payments/connectivity';
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe('sandbox connectivity diagnostics', () => {
  it('only returns allowlisted error codes and never raw errors', () => {
    expect(paymentNetworkErrorCode({ cause: { code: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', message: 'secret' } })).toBe('UNABLE_TO_VERIFY_LEAF_SIGNATURE');
    expect(paymentNetworkErrorCode({ name: 'TimeoutError', message: 'secret' })).toBe('timeout');
    expect(paymentNetworkErrorCode({ cause: { code: 'secret' }, message: 'secret' })).toBe('unknown');
  });
  it('makes a credential-free fixed-host probe and treats HTTP response as network success', async () => {
    const f = vi.fn().mockResolvedValue({ ok: false, status: 405 }); vi.stubGlobal('fetch', f);
    const log = vi.spyOn(console, 'info').mockImplementation(() => {});
    await probeSandboxConnectivity();
    expect(f).toHaveBeenCalledWith('https://sandbox.sslcommerz.com/gwprocess/v4/api.php', expect.objectContaining({ method: 'GET', redirect: 'manual' }));
    expect(log).toHaveBeenCalledWith('SSLCommerz sandbox connectivity: HTTP response received');
  });
  it('logs only a safe code for network failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue({ cause: { code: 'ECONNRESET' }, message: 'secret' }));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await probeSandboxConnectivity();
    expect(log).toHaveBeenCalledWith('SSLCommerz sandbox connectivity: failed (ECONNRESET)');
  });
});
