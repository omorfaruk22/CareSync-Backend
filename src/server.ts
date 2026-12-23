import mongoose from 'mongoose';
import { env } from './config/env';
import { probeSandboxConnectivity, probeSandboxTcp } from './modules/payments/connectivity';
import { startExpiryWorker } from './modules/appointments/expiry';
import { AiChatTurn } from './models/AiChatTurn';
import { AuditEvent } from './models/AuditEvent';
import { SymptomLog } from './models/SymptomLog';
import { Ticket } from './models/Ticket';
import { Clinic } from './models/Clinic';
import { User } from './models/User';
import { Doctor } from './models/Doctor';
import { Department } from './models/Department';
import { Slot } from './models/Slot';
import { Appointment } from './models/Appointment';
import { Payment } from './models/Payment';
import { Refund } from './models/Refund';
import { Prescription } from './models/Prescription';
import { Review } from './models/Review';
import { app } from './app';
import { Wishlist } from './models/Wishlist';

async function main() {
  await mongoose.connect(env.MONGODB_URI);
  // Do not accept traffic before critical uniqueness indexes have been created.
  await Promise.all([User, Doctor, Department, Slot, Appointment, Payment, Refund, Prescription, Review, AiChatTurn, AuditEvent, SymptomLog, Ticket, Clinic, Wishlist].map(model => model.createIndexes()));
  const stopExpiry = startExpiryWorker();
  const server = app.listen(env.PORT, '0.0.0.0', () => {
    console.log(`CareSync listening on ${env.PORT}`);
    if (process.env.PAYMENT_CONNECTIVITY_DIAGNOSTIC === 'true' && process.env.SSLCOMMERZ_IS_LIVE === 'false') { void probeSandboxConnectivity(); void probeSandboxTcp(); }
  });
  const shutdown = () => { stopExpiry(); server.close(() => { mongoose.disconnect().then(() => process.exit(0)).catch(() => process.exit(1)); }); };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
main().catch(err => { console.error('Startup failed', env.NODE_ENV === 'production' ? err?.name || 'Error' : err); process.exit(1); });
