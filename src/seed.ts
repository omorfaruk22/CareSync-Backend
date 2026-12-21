import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from './models/User';
import { Department } from './models/Department';

const departmentNames = ['Cardiology', 'Neurology', 'Pediatrics', 'Dermatology', 'Orthopedics', 'General Medicine'];
async function main() {
  // Seeding does not create JWTs: do not require or copy a production JWT secret locally.
  const config = z.object({
    MONGODB_URI: z.string().min(1),
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    SEED_ADMIN_EMAIL: z.string().trim().email().max(254).transform(value => value.toLowerCase()),
    SEED_ADMIN_PASSWORD: z.string().min(6).refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'Password exceeds bcrypt byte limit'),
  }).parse(process.env);
  if (config.NODE_ENV === 'production' && config.SEED_ADMIN_PASSWORD.length < 12) throw new Error('Production admin passwords must contain at least 12 characters');
  const passwordHash = await bcrypt.hash(config.SEED_ADMIN_PASSWORD, 12);
  await mongoose.connect(config.MONGODB_URI);
  await Promise.all([User.createIndexes(), Department.createIndexes()]);
  const session = await mongoose.startSession();
  try { await session.withTransaction(async () => {
    if (await User.exists({ email: config.SEED_ADMIN_EMAIL }).session(session)) throw new Error('Admin seed email already exists; refusing to overwrite an account');
    await User.create([{ name: 'CareSync Admin', email: config.SEED_ADMIN_EMAIL, passwordHash, role: 'Admin' }], { session });
    for (const name of departmentNames) await Department.updateOne({ name }, { $setOnInsert: { name } }, { upsert: true, session });
  }); } finally { await session.endSession(); }
  console.log('Admin and departments created');
}
main().catch(err => { console.error('Seed failed:', err instanceof z.ZodError ? 'Check the required seed environment variables' : err.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
