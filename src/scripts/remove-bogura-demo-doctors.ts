import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { z } from 'zod';
import { User } from '../models/User';
import { Doctor } from '../models/Doctor';
import { Slot } from '../models/Slot';
import { Appointment } from '../models/Appointment';
import { Review } from '../models/Review';
import { Prescription } from '../models/Prescription';

async function main() {
  const { MONGODB_URI } = z.object({ MONGODB_URI: z.string().min(1), CONFIRM_REMOVE_BOGURA_DEMOS: z.literal('YES') }).parse(process.env);
  const data = z.object({ doctors: z.array(z.object({ name: z.string().min(1) })).length(20) }).parse(JSON.parse(await readFile('data/bogura-reference.json', 'utf8')));
  await mongoose.connect(MONGODB_URI);
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const users: mongoose.Types.ObjectId[] = [];
      const doctors: mongoose.Types.ObjectId[] = [];
      for (const [index, entry] of data.doctors.entries()) {
        const email = `bogura-reference-${String(index + 1).padStart(2, '0')}@example.invalid`;
        const name = `[DEMO] ${entry.name}`;
        const user = await User.findOne({ email, name, role: 'Operator', status: 'suspended', passwordHash: { $exists: false }, googleId: { $exists: false } }).session(session);
        if (!user) throw new Error(`Demo identity ${index + 1} is missing or changed; no records were deleted.`);
        const doctor = await Doctor.findOne({ user: user._id, professionalName: name, verification: 'pending', registrationNumber: 'DEMO-NOT-VERIFIED' }).session(session);
        if (!doctor) throw new Error(`Demo profile ${index + 1} is missing or changed; no records were deleted.`);
        users.push(user._id); doctors.push(doctor._id);
      }
      const filter = { doctor: { $in: doctors } };
      if (await Slot.exists(filter).session(session) || await Appointment.exists(filter).session(session) || await Review.exists(filter).session(session) || await Prescription.exists(filter).session(session)) {
        throw new Error('A demo profile has related records; no records were deleted.');
      }
      const deletedDoctors = await Doctor.deleteMany({ _id: { $in: doctors }, verification: 'pending', registrationNumber: 'DEMO-NOT-VERIFIED' }, { session });
      const deletedUsers = await User.deleteMany({ _id: { $in: users }, status: 'suspended', role: 'Operator' }, { session });
      if (deletedDoctors.deletedCount !== 20 || deletedUsers.deletedCount !== 20) throw new Error('Record count changed; transaction cancelled.');
    });
  } finally { await session.endSession(); }
  console.log('Removed 20 pending Bogura demo doctor profiles and their suspended placeholder accounts. Clinics and other records were not changed.');
}
main().catch(err => { console.error('Demo removal failed:', err instanceof z.ZodError ? 'Check the required environment variables' : err instanceof Error ? err.message : 'Unknown error'); process.exitCode = 1; }).finally(() => mongoose.disconnect());
