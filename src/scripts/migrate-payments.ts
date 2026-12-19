import mongoose from 'mongoose';
import { env } from '../config/env';
// Backfill the original one-payment-per-appointment schema before enabling retries.
async function main() {
  await mongoose.connect(env.MONGODB_URI, { autoIndex: false });
  const collection = mongoose.connection.collection('payments');
  await collection.updateMany({ active: { $exists: false } }, { $set: { active: true } });
  await collection.createIndex({ appointment: 1 }, { unique: true, partialFilterExpression: { active: true }, name: 'one_active_payment_per_appointment' });
  const indexes = await collection.indexes();
  if (indexes.some(index => index.name === 'appointment_1' && index.unique)) await collection.dropIndex('appointment_1');
  console.log('Payment indexes migrated.');
}
main().catch(err => { console.error('Migration failed', err); process.exitCode = 1; }).finally(() => mongoose.disconnect());
