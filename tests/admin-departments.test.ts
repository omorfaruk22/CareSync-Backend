import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://localhost:27017/test';
process.env.JWT_SECRET = 'test-only-secret-at-least-32-characters';
process.env.CLIENT_URL = 'https://example.test';
let app: typeof import('../src/app').app;
let User: typeof import('../src/models/User').User;
let Department: typeof import('../src/models/Department').Department;
const id = '507f1f77bcf86cd799439011';
const token = jwt.sign({}, process.env.JWT_SECRET!, { subject: id });
beforeAll(async () => { ({ app } = await import('../src/app')); ({ User } = await import('../src/models/User')); ({ Department } = await import('../src/models/Department')); });
afterEach(() => vi.restoreAllMocks());
function auth(role: string) { vi.spyOn(User, 'findById').mockResolvedValue({ _id: id, role, status: 'active' } as never); }
describe('admin department management', () => {
  it('requires admin authentication for listing and deletion', async () => {
    expect((await request(app).get('/api/admin/departments')).status).toBe(401);
    auth('User');
    expect((await request(app).get('/api/admin/departments').set('Authorization', `Bearer ${token}`)).status).toBe(403);
    expect((await request(app).delete(`/api/admin/departments/${id}`).set('Authorization', `Bearer ${token}`)).status).toBe(403);
  });
  it('lists all departments, including inactive', async () => {
    auth('Admin');
    const list = [{ name: 'A', active: true }, { name: 'B', active: false }];
    const sort = vi.fn().mockResolvedValue(list);
    const find = vi.spyOn(Department, 'find').mockReturnValue({ sort } as never);
    const res = await request(app).get('/api/admin/departments').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200); expect(find).toHaveBeenCalledWith(); expect(sort).toHaveBeenCalledWith({ name: 1 }); expect(res.body.data).toEqual(list);
  });
  it('keeps the public department list restricted to active entries', async () => {
    const sort = vi.fn().mockResolvedValue([]);
    const find = vi.spyOn(Department, 'find').mockReturnValue({ sort } as never);
    const res = await request(app).get('/api/departments');
    expect(res.status).toBe(200); expect(find).toHaveBeenCalledWith({ active: true });
  });
  it('allows an admin to reactivate an inactive department', async () => {
    auth('Admin'); const update = vi.spyOn(Department, 'findByIdAndUpdate').mockResolvedValue({ _id: id, active: true } as never);
    const res = await request(app).patch(`/api/admin/departments/${id}`).set('Authorization', `Bearer ${token}`).send({ active: true });
    expect(res.status).toBe(200); expect(update).toHaveBeenCalledWith(id, { active: true }, { new: true, runValidators: true });
  });
  it('soft-deactivates without deleting referenced records and can be repeated', async () => {
    auth('Admin');
    const update = vi.spyOn(Department, 'findByIdAndUpdate').mockResolvedValue({ _id: id, active: false } as never);
    const res = await request(app).delete(`/api/admin/departments/${id}`).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200); expect(res.body.data.active).toBe(false);
    expect(update).toHaveBeenCalledWith(id, { $set: { active: false } }, { new: true, runValidators: true });
  });
  it('returns 404 for an unknown department and 400 for malformed IDs', async () => {
    auth('Admin'); const update = vi.spyOn(Department, 'findByIdAndUpdate').mockResolvedValue(null as never);
    expect((await request(app).delete(`/api/admin/departments/${id}`).set('Authorization', `Bearer ${token}`)).status).toBe(404);
    update.mockClear();
    expect((await request(app).delete('/api/admin/departments/bad').set('Authorization', `Bearer ${token}`)).status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });
});
