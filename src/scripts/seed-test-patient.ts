import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../models/User';

async function main() {
  const config = z.object({
    MONGODB_URI: z.string().min(1),
    CONFIRM_TEST_PATIENT_SEED: z.literal('YES'),
    TEST_PATIENT_EMAIL: z.string().trim().email().max(254).transform(value => value.toLowerCase()),
    TEST_PATIENT_PASSWORD: z.string().min(12).regex(/[A-Z]/).regex(/[a-z]/).refine(value => Buffer.byteLength(value, 'utf8') <= 72),
  }).parse(process.env);
  const passwordHash = await bcrypt.hash(config.TEST_PATIENT_PASSWORD, 12);
  await mongoose.connect(config.MONGODB_URI);
  await User.createIndexes();
  // The unique email index makes this safe even if another seed runs concurrently.
  if (await User.exists({ email: config.TEST_PATIENT_EMAIL })) throw new Error('Test patient email already exists; refusing to overwrite an account.');
  await User.create({ name: '[TEST ONLY] Demo Patient', email: config.TEST_PATIENT_EMAIL, passwordHash, role: 'User', status: 'active' });
  console.log('Fictional test patient created. Do not use real patient information.');
}
main().catch(error => {
  if (error instanceof z.ZodError) console.error('Test patient seed failed: check the required test seed environment variables.');
  else if (error && typeof error === 'object' && 'code' in error && error.code === 11000) console.error('Test patient seed failed: email already exists; no account was overwritten.');
  else console.error('Test patient seed failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
