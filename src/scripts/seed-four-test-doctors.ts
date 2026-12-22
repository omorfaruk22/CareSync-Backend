import 'dotenv/config';
import mongoose from 'mongoose';
import { z } from 'zod';
import { User } from '../models/User';
import { Doctor } from '../models/Doctor';
import { Department } from '../models/Department';
import { Slot } from '../models/Slot';
import { TEST_DOCTOR_BIO, testSlotTimes } from './test-doctor-data';

// These reserved addresses cannot receive mail and have no password or Google ID.
// The accounts are deliberately not usable for operator login.
export const TEST_PROFILES = [1, 2, 3, 4].map(n => ({
  name: `[TEST ONLY - NOT A DOCTOR] Booking Demo ${n + 1}`,
  email: `caresync-booking-demo-${n + 1}@example.invalid`,
}));

async function main() {
  const config = z.object({ MONGODB_URI: z.string().min(1), CONFIRM_FOUR_TEST_DOCTORS: z.literal('YES') }).parse(process.env);
  await mongoose.connect(config.MONGODB_URI);
  await Promise.all([User.createIndexes(), Doctor.createIndexes(), Department.createIndexes(), Slot.createIndexes()]);
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      if (await User.exists({ email: { $in: TEST_PROFILES.map(p => p.email) } }).session(session)) {
        throw new Error('A test profile email already exists; refusing to create or overwrite any profiles.');
      }
      const department = await Department.findOneAndUpdate({ name: 'General Medicine' }, { $setOnInsert: { name: 'General Medicine', active: true } }, { upsert: true, new: true, session });
      if (!department.active) throw new Error('General Medicine department is inactive; no profiles were created.');
      const times = testSlotTimes(new Date());
      for (const profile of TEST_PROFILES) {
        const [user] = await User.create([{ name: profile.name, email: profile.email, role: 'Operator', status: 'active' }], { session });
        const [doctor] = await Doctor.create([{ user: user._id, professionalName: profile.name, department: department._id,
          registrationNumber: 'TEST-ONLY-NOT-A-LICENSE', qualifications: ['Fictional test profile - not a physician'],
          location: 'Bogura (TEST ONLY)', consultationFee: 100, biography: TEST_DOCTOR_BIO, verification: 'verified' }], { session });
        await Slot.create(times.map(({ startAt, endAt }) => ({ doctor: doctor._id, doctorName: profile.name, startAt, endAt, fee: 100, mode: 'Online', status: 'available' })), { session, ordered: true });
      }
    });
  } finally { await session.endSession(); }
  console.log('Created four fictional test profiles and 20 online test slots. No medical service is provided; operator login is disabled.');
}

if (require.main === module) {
  main().catch(err => { console.error('Test seed failed:', err instanceof z.ZodError ? 'Check the required test seed environment variables' : err instanceof Error ? err.message : 'Unknown error'); process.exitCode = 1; }).finally(() => mongoose.disconnect());
}
