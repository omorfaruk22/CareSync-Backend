import { beforeAll, afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://localhost:27017/test';
process.env.JWT_SECRET = 'test-only-secret-at-least-32-characters';
process.env.CLIENT_URL = 'https://caresync-health-fawn.vercel.app';
let app: typeof import('../src/app').app;
let User: typeof import('../src/models/User').User;
let Doctor: typeof import('../src/models/Doctor').Doctor;
let Appointment: typeof import('../src/models/Appointment').Appointment;
let Prescription: typeof import('../src/models/Prescription').Prescription;
const doctorUser = '507f1f77bcf86cd799439011';
const doctorId = '507f1f77bcf86cd799439012';
const appointmentId = '507f1f77bcf86cd799439013';
const patientId = '507f1f77bcf86cd799439014';
const token = jwt.sign({}, process.env.JWT_SECRET!, { subject: doctorUser, expiresIn: '1h' });
beforeAll(async () => {
  ({ app } = await import('../src/app')); ({ User } = await import('../src/models/User'));
  ({ Doctor } = await import('../src/models/Doctor')); ({ Appointment } = await import('../src/models/Appointment'));
  ({ Prescription } = await import('../src/models/Prescription'));
});
afterEach(() => vi.restoreAllMocks());
function setup() {
  vi.spyOn(User, 'findById').mockResolvedValue({ _id: doctorUser, role: 'Operator', status: 'active' } as never);
  vi.spyOn(Doctor, 'findOne').mockResolvedValue({ _id: doctorId } as never);
  vi.spyOn(Appointment, 'findOne').mockResolvedValue({ _id: appointmentId, patient: patientId } as never);
  return vi.spyOn(Prescription, 'create').mockImplementation((async (data: unknown) => data) as never);
}
describe('prescription creation and issuance', () => {
  it('issues immediately for the frontend Issue prescription action', async () => {
    const create = setup();
    const res = await request(app).post('/api/prescriptions').set('Authorization', `Bearer ${token}`).send({ appointmentId, details: 'Consultation details' });
    expect(res.status).toBe(201); expect(res.body.message).toBe('Prescription issued');
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ patient: patientId, doctor: doctorId, appointment: appointmentId, issuedAt: expect.any(Date) }));
  });
  it('keeps a prescription unissued when explicitly saved as a draft', async () => {
    const create = setup();
    const res = await request(app).post('/api/prescriptions').set('Authorization', `Bearer ${token}`).send({ appointmentId, details: 'Draft details', draft: true });
    expect(res.status).toBe(201); expect(res.body.message).toBe('Prescription draft created');
    expect(create).toHaveBeenCalledWith(expect.not.objectContaining({ issuedAt: expect.anything() }));
  });
  it('does not create a prescription without an authorized consultation', async () => {
    setup(); vi.mocked(Appointment.findOne).mockResolvedValue(null as never);
    const res = await request(app).post('/api/prescriptions').set('Authorization', `Bearer ${token}`).send({ appointmentId, details: 'Details' });
    expect(res.status).toBe(403); expect(Prescription.create).not.toHaveBeenCalled();
  });
});
