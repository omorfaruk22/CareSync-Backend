import { createServer } from 'node:http';
import { probeSandboxConnectivity, probeSandboxTcp } from '../modules/payments/connectivity';

// Standalone hosting probe only. It has no database access, authentication,
// credentials, payment endpoints, or configurable destination.
export function createProbeServer() {
  return createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
    res.end('CareSync sandbox connectivity probe only. Check service logs. No payments are processed.\n');
  });
}
if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
  createProbeServer().listen(port, '0.0.0.0', () => {
    console.log(`Sandbox probe listening on ${port}`);
    void Promise.all([probeSandboxConnectivity(), probeSandboxTcp()]).catch(() => console.error('Sandbox diagnostic unavailable'));
  });
}
