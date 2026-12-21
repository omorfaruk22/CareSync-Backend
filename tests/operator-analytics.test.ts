import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://localhost:27017/test';
process.env.JWT_SECRET = 'test-only-secret-at-least-32-characters';
process.env.CLIENT_URL = 'https://example.test';
let app: typeof import('../src/app').app;
let User: typeof import('../src/models/User').User;
let Doctor: typeof import('../src/models/Doctor').Doctor;
let Appointment: typeof import('../src/models/Appointment').Appointment;
let Review: typeof import('../src/models/Review').Review;
const id = '507f1f77bcf86cd799439011';
const token = jwt.sign({}, process.env.JWT_SECRET!, { subject: id });
beforeAll(async () => { ({ app } = await import('../src/app')); ({ User } = await import('../src/models/User')); ({ Doctor } = await import('../src/models/Doctor')); ({ Appointment } = await import('../src/models/Appointment')); ({ Review } = await import('../src/models/Review')); });
afterEach(() => vi.restoreAllMocks());
function setup(totals: object[]) {
  vi.spyOn(User, 'findById').mockResolvedValue({ _id: id, role: 'Operator', status: 'active' } as never);
  vi.spyOn(Doctor, 'findOne').mockResolvedValue({ _id: id } as never);
  const aggregate = vi.spyOn(Appointment, 'aggregate').mockReturnValueOnce(Promise.resolve(totals) as never).mockReturnValueOnce(Promise.resolve([]) as never);
  vi.spyOn(Review, 'aggregate').mockReturnValue(Promise.resolve([]) as never);
  return aggregate;
}
describe('operator appointment counts', () => {
  it('returns completed and pending counts in the response', async () => {
    const aggregate = setup([{ appointments: 3, completedAppointments: 1, pendingAppointments: 2, revenue: 0 }]);
    const res = await request(app).get('/api/analytics/operator').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200); expect(res.body.data.totals).toEqual({ appointments: 3, completedAppointments: 1, pendingAppointments: 2, revenue: 0 });
    const pipeline = aggregate.mock.calls[0][0] as any[];
    expect(pipeline[0].$match.doctor).toBe(id);
    expect(pipeline[1].$group.completedAppointments.$sum.$cond).toEqual([{ $eq: ['$status', 'Completed'] }, 1, 0]);
    expect(pipeline[1].$group.pendingAppointments.$sum.$cond).toEqual([{ $eq: ['$status', 'Pending'] }, 1, 0]);
  });
  it('returns zero counts with no appointments', async () => {
    setup([]);
    const res = await request(app).get('/api/analytics/operator').set('Authorization', `Bearer ${token}`);
    expect(res.body.data.totals).toEqual({ appointments: 0, completedAppointments: 0, pendingAppointments: 0, revenue: 0 });
  });
});
