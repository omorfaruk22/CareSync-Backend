import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
process.env.NODE_ENV='test'; process.env.MONGODB_URI='mongodb://localhost:27017/test'; process.env.JWT_SECRET='test-only-secret-at-least-32-characters'; process.env.CLIENT_URL='https://example.test';
let app: typeof import('../src/app').app;
let User: typeof import('../src/models/User').User;
let Payment: typeof import('../src/models/Payment').Payment;
let Appointment: typeof import('../src/models/Appointment').Appointment;
let Doctor: typeof import('../src/models/Doctor').Doctor;
let Refund: typeof import('../src/models/Refund').Refund;
const id='507f1f77bcf86cd799439011', other='507f1f77bcf86cd799439012';
const token=`Bearer ${jwt.sign({}, process.env.JWT_SECRET!, {subject:id})}`;
beforeAll(async()=>{ ({app}=await import('../src/app')); ({User}=await import('../src/models/User')); ({Payment}=await import('../src/models/Payment')); ({Appointment}=await import('../src/models/Appointment')); ({Doctor}=await import('../src/models/Doctor')); ({Refund}=await import('../src/models/Refund')); });
afterEach(()=>vi.restoreAllMocks());
function auth(role:string){vi.spyOn(User,'findById').mockResolvedValueOnce({_id:id,role,status:'active'} as never);}
describe('verified invoice data',()=>{
  it('requires authentication and forbids operator access',async()=>{
    expect((await request(app).get(`/api/payments/${other}/invoice`)).status).toBe(401);
    auth('Operator');expect((await request(app).get(`/api/payments/${other}/invoice`).set('Authorization',token)).status).toBe(403);
  });
  it('restricts patient queries to their own verified payment',async()=>{
    auth('User');const find=vi.spyOn(Payment,'findOne').mockResolvedValue(null as never);
    expect((await request(app).get(`/api/payments/${other}/invoice`).set('Authorization',token)).status).toBe(404);
    expect(find).toHaveBeenCalledWith({_id:other,status:'Paid',gatewayState:'verified',patient:id});
  });
  it('allows an administrator to request a verified invoice without spoofing patient ownership',async()=>{
    auth('Admin');const find=vi.spyOn(Payment,'findOne').mockResolvedValue(null as never);
    expect((await request(app).get(`/api/payments/${other}/invoice`).set('Authorization',token)).status).toBe(404);
    expect(find).toHaveBeenCalledWith({_id:other,status:'Paid',gatewayState:'verified'});
  });
  it('refuses an invoice when payment and booking amount differ',async()=>{
    auth('User');vi.spyOn(Payment,'findOne').mockResolvedValue({_id:other,appointment:other,patient:id,bookingReference:'ref',currency:'BDT',amount:100,paidAt:new Date()} as never);
    vi.spyOn(Appointment,'findOne').mockResolvedValue({amount:90} as never);
    expect((await request(app).get(`/api/payments/${other}/invoice`).set('Authorization',token)).status).toBe(409);
  });
  it('returns server-derived invoice fields for the owner without secret gateway IDs',async()=>{
    auth('User');vi.spyOn(Payment,'findOne').mockResolvedValue({_id:other,appointment:other,patient:id,bookingReference:'ref',currency:'BDT',amount:100,paidAt:new Date('2026-01-01'),status:'Paid',transactionId:'test-tx'} as never);
    vi.spyOn(Appointment,'findOne').mockResolvedValue({amount:100,doctor:other,appointmentDate:new Date('2026-02-01'),mode:'Online',status:'Confirmed'} as never);
    vi.spyOn(User,'findById').mockReturnValueOnce({select:vi.fn().mockResolvedValue({name:'Test Patient',email:'test@example.test'})} as never);
    vi.spyOn(Doctor,'findById').mockReturnValue({select:()=>({populate:vi.fn().mockResolvedValue({professionalName:'Test',registrationNumber:'TEST',department:{name:'Test'}})})} as never);
    vi.spyOn(Refund,'findOne').mockReturnValue({select:vi.fn().mockResolvedValue(null)} as never);
    const r=await request(app).get(`/api/payments/${other}/invoice`).set('Authorization',token);
    expect(r.status).toBe(200);expect(r.body.data.fee.total).toBe(100);expect(r.body.data.payment.status).toBe('Paid');expect(JSON.stringify(r.body)).not.toContain('bankTransactionId');
  });
});
