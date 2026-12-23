import 'dotenv/config';
import mongoose from 'mongoose';
import { z } from 'zod';
import { User } from '../models/User';
import { Doctor } from '../models/Doctor';
import { Slot } from '../models/Slot';
import { TEST_DOCTOR_NAME } from './test-doctor-data';
import { TEST_PROFILES } from './seed-four-test-doctors';

// Dates are Bangladesh local dates; times below are 10:00 and 11:00, respectively.
export function testSchedule(firstDay: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(firstDay)) throw new Error('TEST_SLOT_START_DATE must be YYYY-MM-DD');
  const first = new Date(`${firstDay}T00:00:00+06:00`);
  if (Number.isNaN(first.getTime()) || new Date(first.getTime() + 6 * 3600000).toISOString().slice(0, 10) !== firstDay) throw new Error('Invalid start date');
  return Array.from({ length: 7 }, (_, day) => (['In-Person', 'Online'] as const).map((mode, i) => {
    const startAt = new Date(first.getTime() + day * 86400000 + (10 + i) * 3600000);
    return { startAt, endAt: new Date(startAt.getTime() + 30 * 60000), mode };
  })).flat();
}

async function main() {
  const config = z.object({ MONGODB_URI: z.string().min(1), CONFIRM_TEST_SLOTS: z.literal('YES'), TEST_SLOT_START_DATE: z.string() }).parse(process.env);
  const times = testSchedule(config.TEST_SLOT_START_DATE);
  if (times.some(t => t.startAt.getTime() <= Date.now())) throw new Error('All test slot times must be in the future');
  await mongoose.connect(config.MONGODB_URI);
  const users = await User.find({ $or: [{ email: { $in: TEST_PROFILES.map(p => p.email) } }, { name: TEST_DOCTOR_NAME }] , role: 'Operator', status: 'active' }).select('_id name email').lean();
  const doctors = await Doctor.find({ user: { $in: users.map(u => u._id) }, professionalName: { $in: [TEST_DOCTOR_NAME, ...TEST_PROFILES.map(p => p.name)] }, registrationNumber: 'TEST-ONLY-NOT-A-LICENSE', verification: 'verified' }).lean();
  if (!doctors.length) throw new Error('No matching verified fictional test doctors found');
  let created = 0, skipped = 0;
  for (const doctor of doctors) {
    const session = await mongoose.startSession();
    let added = 0, ignored = 0;
    try {
      await session.withTransaction(async () => {
        added = 0; ignored = 0;
        const locked = await Doctor.findOneAndUpdate({ _id: doctor._id, verification: 'verified', registrationNumber: 'TEST-ONLY-NOT-A-LICENSE' }, { $inc: { scheduleVersion: 1 } }, { session });
        if (!locked) throw new Error('Test doctor changed; aborting');
        for (const time of times) {
          if (await Slot.exists({ doctor: doctor._id, startAt: { $lt: time.endAt }, endAt: { $gt: time.startAt } }).session(session)) { ignored++; continue; }
          await Slot.create([{ doctor: doctor._id, doctorName: doctor.professionalName, clinic: doctor.clinic, fee: doctor.consultationFee, status: 'available', ...time }], { session });
          added++;
        }
      });
      created += added; skipped += ignored;
    } finally { await session.endSession(); }
  }
  console.log(`Fictional test doctors: ${doctors.length}; slots created: ${created}; overlapping existing slots skipped: ${skipped}. No real consultations are offered.`);
}
if (require.main === module) main().catch(err => { console.error('Test slots failed:', err instanceof z.ZodError ? 'Check required environment variables' : err instanceof Error ? err.message : 'Unknown error'); process.exitCode = 1; }).finally(() => mongoose.disconnect());
