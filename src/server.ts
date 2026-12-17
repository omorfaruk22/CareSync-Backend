import mongoose from 'mongoose';
import { env } from './config/env';
import { startExpiryWorker } from './modules/appointments/expiry';
import { app } from './app';

async function main() {
  await mongoose.connect(env.MONGODB_URI);
  const stopExpiry = startExpiryWorker();
  const server = app.listen(env.PORT, '0.0.0.0', () => console.log(`CareSync listening on ${env.PORT}`));
  const shutdown = () => { stopExpiry(); server.close(() => { mongoose.disconnect().then(() => process.exit(0)).catch(() => process.exit(1)); }); };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
main().catch(err => { console.error('Startup failed', err); process.exit(1); });
