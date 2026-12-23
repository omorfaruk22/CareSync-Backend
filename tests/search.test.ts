import { beforeAll, afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://localhost:27017/test';
process.env.JWT_SECRET = 'test-only-secret-at-least-32-characters';
process.env.CLIENT_URL = 'https://caresync-health.vercel.app';
let app: typeof import('../src/app').app;
let Doctor: typeof import('../src/models/Doctor').Doctor;
beforeAll(async () => { ({ app } = await import('../src/app')); ({ Doctor } = await import('../src/models/Doctor')); });
afterEach(() => vi.restoreAllMocks());
describe('specialist compound search', () => {
  it('combines filters and applies pagination and deterministic sorting', async () => {
    const chain = { populate: vi.fn().mockReturnThis(), sort: vi.fn().mockReturnThis(), skip: vi.fn().mockReturnThis(), limit: vi.fn().mockResolvedValue([]) };
    const find = vi.spyOn(Doctor, 'find').mockReturnValue(chain as never);
    vi.spyOn(Doctor, 'countDocuments').mockResolvedValue(11 as never);
    const response = await request(app).get('/api/doctors').query({ department: '507f1f77bcf86cd799439011', location: 'Dhaka', search: 'heart.*', minFee: 200, maxFee: 1000, sort: 'fee_asc', page: 2, limit: 4 });
    expect(response.status).toBe(200);
    expect(find).toHaveBeenCalledWith(expect.objectContaining({ verification: 'verified', department: '507f1f77bcf86cd799439011', location: { $regex: 'Dhaka', $options: 'i' }, consultationFee: { $gte: 200, $lte: 1000 }, $or: expect.any(Array) }));
    expect(chain.sort).toHaveBeenCalledWith({ consultationFee: 1, _id: 1 });
    expect(chain.skip).toHaveBeenCalledWith(4); expect(chain.limit).toHaveBeenCalledWith(4);
    expect(response.body.data.pagination).toEqual({ total: 11, page: 2, pageSize: 4, totalPages: 3 });
  });
  it.each([{ page: 0 }, { limit: 101 }, { sort: 'unknown' }, { department: 'not-an-id' }, { minFee: -1 }, { location: { $ne: 'x' } }])('rejects invalid or operator-shaped filter %o', async (query) => {
    const find = vi.spyOn(Doctor, 'find');
    expect((await request(app).get('/api/doctors').query(query)).status).toBe(400);
    expect(find).not.toHaveBeenCalled();
  });
  it('rejects an inverted fee range before searching', async () => {
    const find = vi.spyOn(Doctor, 'find');
    const response = await request(app).get('/api/doctors').query({ minFee: 1000, maxFee: 100 });
    expect(response.status).toBe(400); expect(find).not.toHaveBeenCalled();
  });
});
