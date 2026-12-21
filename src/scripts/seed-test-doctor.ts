import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../models/User';
import { Doctor } from '../models/Doctor';
import { Department } from '../models/Department';
import { Slot } from '../models/Slot';
import { TEST_DOCTOR_NAME, TEST_DOCTOR_BIO, testSlotTimes } from './test-doctor-data';

async function main() {
  const config = z.object({
    MONGODB_URI: z.string().min(1),
    CONFIRM_TEST_DOCTOR_SEED: z.literal('YES'),
    TEST_DOCTOR_EMAIL: z.string().trim().email().max(254).transform(x => x.toLowerCase()),
    TEST_DOCTOR_PASSWORD: z.string().min(12).refine(x => Buffer.byteLength(x, 'utf8') <= 72),
  }).parse(process.env);
  const passwordHash = await bcrypt.hash(config.TEST_DOCTOR_PASSWORD, 12);
  await mongoose.connect(config.MONGODB_URI);
  await Promise.all([User.createIndexes(), Doctor.createIndexes(), Department.createIndexes(), Slot.createIndexes()]);
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      if (await User.exists({ email: config.TEST_DOCTOR_EMAIL }).session(session)) throw new Error('Test doctor email already exists; refusing to overwrite any account.');
      const department = await Department.findOneAndUpdate({ name: 'General Medicine' }, { $setOnInsert: { name: 'General Medicine', active: true } }, { upsert: true, new: true, session });
      if (!department.active) throw new Error('General Medicine department is inactive; no data were created.');
      const [user] = await User.create([{ name: TEST_DOCTOR_NAME, email: config.TEST_DOCTOR_EMAIL, passwordHash, role: 'Operator', status: 'active' }], { session });
      const [doctor] = await Doctor.create([{ user: user._id, professionalName: TEST_DOCTOR_NAME, department: department._id,
        registrationNumber: 'TEST-ONLY-NOT-A-LICENSE', qualifications: ['Fictional test profile - not a physician'], location: 'Bogura (TEST ONLY)',
        consultationFee: 100, biography: TEST_DOCTOR_BIO, verification: 'verified' }], { session });
      await Slot.create(testSlotTimes(new Date()).map(({ startAt, endAt }) => ({ doctor: doctor._id, doctorName: TEST_DOCTOR_NAME,
        startAt, endAt, fee: 100, mode: 'Online', status: 'available' })), { session });
    });
  } finally { await session.endSession(); }
  console.log('Fictional test operator and 5 online test slots created. No real medical service is provided.');
}
main().catch(err => { console.error('Test seed failed:', err instanceof z.ZodError ? 'Check the required test seed environment variables' : err instanceof Error ? err.message : 'Unknown error'); process.exitCode = 1; }).finally(() => mongoose.disconnect());
