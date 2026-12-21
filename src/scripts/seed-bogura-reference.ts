import 'dotenv/config';
import mongoose from 'mongoose';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { User } from '../models/User';
import { Department } from '../models/Department';
import { Doctor } from '../models/Doctor';
import { Clinic } from '../models/Clinic';

// Public directory entries are NOT verified doctor applications or real appointments.
const record = z.object({
  doctors: z.array(z.object({ name: z.string().min(1), specialty_as_listed: z.string().min(1), source: z.string().url() })),
  facilities: z.array(z.object({ name: z.string().min(1), address_as_listed: z.string().min(1), source: z.string().url() })),
});
async function main() {
  if (process.env.CONFIRM_BOGURA_REFERENCE_SEED !== 'YES') throw new Error('Set CONFIRM_BOGURA_REFERENCE_SEED=YES for the assignment test database only.');
  if (!process.env.MONGODB_URI) throw new Error('Set MONGODB_URI for the test database.');
  const data = record.parse(JSON.parse(await readFile('data/bogura-reference.json', 'utf8')));
  if (data.doctors.length !== 20 || data.facilities.length !== 20) throw new Error('Expected exactly 20 doctors and 20 facilities.');
  await mongoose.connect(process.env.MONGODB_URI);
  await Promise.all([User.createIndexes(), Department.createIndexes(), Doctor.createIndexes()]);
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      for (const facility of data.facilities) {
        const name = `[DEMO] ${facility.name}`;
        if (!await Clinic.exists({ name }).session(session)) await Clinic.create([{ name, address: facility.address_as_listed, description: `DEMO reference only; not an affiliation. Directory: ${facility.source}`, active: false }], { session });
      }
      for (const [index, entry] of data.doctors.entries()) {
        const name = `[DEMO] ${entry.name}`;
        const email = `bogura-reference-${String(index + 1).padStart(2, '0')}@example.invalid`;
        const existing = await User.findOne({ email }).session(session);
        // Never take over or overwrite an existing account, even if the seed is repeated.
        if (existing) {
          const profile = await Doctor.findOne({ user: existing._id, professionalName: name }).session(session);
          if (!profile || existing.status !== 'suspended' || existing.role !== 'Operator') throw new Error(`Seed identity conflict for record ${index + 1}; no changes made.`);
          continue;
        }
        const [user] = await User.create([{ name, email, role: 'Operator', status: 'suspended' }], { session });
        const department = await Department.findOneAndUpdate({ name: entry.specialty_as_listed }, { $setOnInsert: { name: entry.specialty_as_listed } }, { upsert: true, new: true, session, runValidators: true });
        await Doctor.create([{ user: user._id, professionalName: name, department: department._id,
          registrationNumber: 'DEMO-NOT-VERIFIED', location: 'Bogura', consultationFee: 0,
          biography: `DEMO reference only. Registration and fee are placeholders, not real information. No booking or affiliation is implied. Source: ${entry.source}`,
          verification: 'pending' }], { session });
      }
    });
  } finally { await session.endSession(); }
  console.log('Reference data added: 20 pending demo doctor records and 20 inactive demo facilities. No booking slots created.');
}
main().catch(err => { console.error('Reference seed failed:', err instanceof Error ? err.message : 'Unknown error'); process.exitCode = 1; }).finally(() => mongoose.disconnect());
