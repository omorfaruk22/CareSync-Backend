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

/** A TCP handshake only; it does not transmit credentials or disable TLS verification. */
export async function probeSandboxTcp(): Promise<void> {
  const { createConnection } = await import('node:net');
  try {
    await new Promise<void>((resolve, reject) => {
      const socket = createConnection({ host: 'sandbox.sslcommerz.com', port: 443, family: 4 });
      socket.setTimeout(10000);
      socket.once('connect', () => { socket.destroy(); resolve(); });
      socket.once('timeout', () => { socket.destroy(); reject({ name: 'TimeoutError' }); });
      socket.once('error', error => { socket.destroy(); reject(error); });
    });
    console.info('SSLCommerz sandbox TCP IPv4: connected');
  } catch (error) {
    console.error(`SSLCommerz sandbox TCP IPv4: failed (${paymentNetworkErrorCode(error)})`);
  }
}
