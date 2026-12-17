import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { env } from './config/env';
import { User } from './models/User';
import { Department } from './models/Department';

async function main() {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password || password.length < (env.NODE_ENV === 'production' ? 12 : 6)) throw new Error('Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD explicitly (production requires 12+ characters)');
  await mongoose.connect(env.MONGODB_URI);
  if (await User.exists({ email })) throw new Error('Admin seed email already exists; refusing to overwrite an account');
  await User.create({ name: 'CareSync Admin', email, passwordHash: await bcrypt.hash(password, 12), role: 'Admin' });
  for (const name of ['Cardiology', 'Neurology', 'Pediatrics', 'Dermatology', 'Orthopedics', 'General Medicine']) {
    await Department.updateOne({ name }, { $setOnInsert: { name } }, { upsert: true });
  }
  console.log('Admin and departments created');
}
main().catch(err => { console.error(err); process.exitCode = 1; }).finally(() => mongoose.disconnect());
