import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
const uri = process.env.MONGODB_TEST_URI;
const confirmedDisposable = process.env.CONFIRM_DISPOSABLE_MONGODB === 'YES';
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = uri || 'mongodb://localhost:27017/test';
process.env.JWT_SECRET = 'test-only-secret-at-least-32-characters';
process.env.CLIENT_URL = 'https://caresync-health.vercel.app';
// Run only against a dedicated disposable MongoDB replica-set database.
describe.skipIf(!uri || !confirmedDisposable)('MongoDB transactional integration', () => {
  let mongoose: typeof import('mongoose').default;
  let app: typeof import('../src/app').app;
  let User: typeof import('../src/models/User').User;
  let Doctor: typeof import('../src/models/Doctor').Doctor;
  let Slot: typeof import('../src/models/Slot').Slot;
  let Appointment: typeof import('../src/models/Appointment').Appointment;
  let Department: typeof import('../src/models/Department').Department;
  let Payment: typeof import('../src/models/Payment').Payment;
  let Review: typeof import('../src/models/Review').Review;
  let doctor: any, patients: any[], operator: any, department: any;
  const bearer = (id: unknown) => `Bearer ${jwt.sign({}, process.env.JWT_SECRET!, { subject: String(id), expiresIn: '1h' })}`;
  beforeAll(async () => {
    mongoose = (await import('mongoose')).default;
    ({ app } = await import('../src/app')); ({ User } = await import('../src/models/User')); ({ Doctor } = await import('../src/models/Doctor')); ({ Slot } = await import('../src/models/Slot')); ({ Appointment } = await import('../src/models/Appointment')); ({ Department } = await import('../src/models/Department')); ({ Payment } = await import('../src/models/Payment')); ({ Review } = await import('../src/models/Review'));
    await mongoose.connect(uri!);
    if (!/^caresync_test_[a-z0-9_]+$/i.test(mongoose.connection.name)) { await mongoose.disconnect(); throw new Error('Use a dedicated disposable database named caresync_test_<suffix>'); }
    await Promise.all([User.init(), Doctor.init(), Appointment.init(), Slot.init(), Department.init(), Payment.init(), Review.init()]);
    const tag = randomUUID();
    operator = await User.create({ name: 'Operator', email: `${tag}-o@example.test`, role: 'Operator' });
    patients = await User.create(Array.from({ length: 4 }, (_, index) => ({ name: `Patient ${index}`, email: `${tag}-${index}@example.test`, role: 'User' })));
    department = await Department.create({ name: `Test ${tag}` });
    doctor = await Doctor.create({ user: operator._id, professionalName: 'Test doctor', department: department._id, registrationNumber: tag, location: 'Test', consultationFee: 100, verification: 'verified' });
  }, 30000);
  afterAll(async () => {
    if (!mongoose) return;
    if (doctor) { await Review.deleteMany({ doctor: doctor._id }); await Payment.deleteMany({ patient: { $in: (patients || []).map(p => p._id) } }); await Appointment.deleteMany({ doctor: doctor._id }); await Slot.deleteMany({ doctor: doctor._id }); await Doctor.deleteOne({ _id: doctor._id }); }
    if (department) await Department.deleteOne({ _id: department._id });
    if (operator) await User.deleteMany({ _id: { $in: [operator._id, ...(patients || []).map(p => p._id)] } });
    await mongoose.disconnect();
  }, 30000);
  it('serializes concurrent overlapping slot creation', async () => {
    const startAt = new Date(Date.now() + 86400000).toISOString();
    const endAt = new Date(Date.now() + 90000000).toISOString();
    const responses = await Promise.all([0, 1].map(() => request(app).post('/api/slots').set('Authorization', bearer(operator._id)).send({ startAt, endAt, fee: 100, mode: 'Online' })));
    expect(responses.map(r => r.status).sort()).toEqual([201,409]);
  }, 30000);
  it('allows only one simultaneous reservation for a slot', async () => {
    const slot = await Slot.findOne({ doctor: doctor._id }); expect(slot).toBeTruthy();
    const responses = await Promise.all(patients.map(patient => request(app).post('/api/appointments').set('Authorization', bearer(patient._id)).send({ slotId: String(slot!._id), doctorId: String(doctor._id) })));
    expect(responses.map(r => r.status).sort()).toEqual([201,409,409,409]);
    expect(await Appointment.countDocuments({ slot: slot!._id, status: 'Pending' })).toBe(1);
    expect(await Appointment.countDocuments({ slot: slot!._id, status: 'Confirmed' })).toBe(0);
    expect((await Slot.findById(slot!._id))?.status).toBe('reserved');
    expect(await Payment.countDocuments({ patient: { $in: patients.map(p => p._id) } })).toBe(0);
    expect(responses.filter(r => r.status === 409).every(r => r.body.success === false)).toBe(true);
  }, 30000);
  it('aggregates revenue, monthly volume and rating for only the authenticated operator', async () => {
    const initial = await Appointment.findOne({ doctor: doctor._id, status: 'Pending' });
    expect(initial).toBeTruthy();
    const startAt = initial!.appointmentDate;
    const slot = await Slot.create({ doctor: doctor._id, doctorName: 'Test doctor', startAt, endAt: new Date(startAt.getTime() + 1800000), fee: 200, mode: 'Online', status: 'reserved' });
    const appointment = await Appointment.create({ patient: patients[1]._id, doctor: doctor._id, slot: slot._id, appointmentDate: startAt, mode: 'Online', amount: 200, bookingReference: randomUUID(), status: 'Confirmed', paymentStatus: 'Paid' });
    await Review.create({ patient: patients[1]._id, doctor: doctor._id, appointment: appointment._id, rating: 4, feedback: 'Fictional integration test review.' });
    const res = await request(app).get('/api/analytics/operator').set('Authorization', bearer(operator._id));
    expect(res.status).toBe(200);
    expect(res.body.data.totals).toMatchObject({ appointments: 2, pendingAppointments: 1, revenue: 200 });
    expect(res.body.data.ratings).toMatchObject({ averageRating: 4, count: 1 });
    expect(res.body.data.monthly).toEqual(expect.arrayContaining([expect.objectContaining({ month: startAt.toISOString().slice(0, 7), appointments: 2 })]));
    expect((await request(app).get('/api/analytics/operator').set('Authorization', bearer(patients[0]._id))).status).toBe(403);
  }, 30000);
  it('expires only unlocked unpaid reservations and releases their slots', async () => {
    const { expireUnpaidReservations } = await import('../src/modules/appointments/expiry');
    const startAt = new Date(Date.now() + 172800000), endAt = new Date(Date.now() + 176400000);
    const slots = await Slot.create([
      { doctor: doctor._id, doctorName: 'Test doctor', startAt, endAt, fee: 100, mode: 'Online', status: 'reserved' },
      { doctor: doctor._id, doctorName: 'Test doctor', startAt, endAt, fee: 100, mode: 'Online', status: 'reserved' },
    ]);
    const past = new Date(Date.now() - 1000);
    const appointments = await Appointment.create(slots.map((slot, index) => ({ patient: patients[index]._id, doctor: doctor._id, slot: slot._id, appointmentDate: startAt, mode: 'Online', amount: 100, bookingReference: randomUUID(), reservationExpiresAt: past, paymentLocked: index === 1 })));
    await expireUnpaidReservations(new Date());
    const expired = await Appointment.findById(appointments[0]._id); const locked = await Appointment.findById(appointments[1]._id);
    expect(expired?.status).toBe('Cancelled'); expect(locked?.status).toBe('Pending');
    expect((await Slot.findById(slots[0]._id))?.status).toBe('available'); expect((await Slot.findById(slots[1]._id))?.status).toBe('reserved');
  }, 30000);

});
