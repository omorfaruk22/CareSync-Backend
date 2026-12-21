import { paymentNetworkErrorCode } from './diagnostics';

/** Opt-in sandbox-only probe: no credentials, payment session, or user data. */
export async function probeSandboxConnectivity(): Promise<void> {
  try {
    // Any HTTP status shows that HTTPS communication succeeded, not that payment works.
    await fetch('https://sandbox.sslcommerz.com/gwprocess/v4/api.php', { method: 'GET', signal: AbortSignal.timeout(10000), redirect: 'manual' });
    console.info('SSLCommerz sandbox connectivity: HTTP response received');
  } catch (error) {
    console.error(`SSLCommerz sandbox connectivity: failed (${paymentNetworkErrorCode(error)})`);
  }
}
