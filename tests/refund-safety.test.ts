import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
process.env.NODE_ENV='test'; process.env.MONGODB_URI='mongodb://localhost:27017/test'; process.env.JWT_SECRET='test-only-secret-at-least-32-characters'; process.env.CLIENT_URL='https://example.test';
let app: typeof import('../src/app').app;
let User: typeof import('../src/models/User').User;
let Refund: typeof import('../src/models/Refund').Refund;
let Appointment: typeof import('../src/models/Appointment').Appointment;
let Slot: typeof import('../src/models/Slot').Slot;
const id='507f1f77bcf86cd799439011', refundId='507f1f77bcf86cd799439012';
const token=`Bearer ${jwt.sign({},process.env.JWT_SECRET!,{subject:id})}`;
beforeAll(async()=>{({app}=await import('../src/app'));({User}=await import('../src/models/User'));({Refund}=await import('../src/models/Refund'));({Appointment}=await import('../src/models/Appointment'));({Slot}=await import('../src/models/Slot'));});
beforeEach(()=>{process.env.SSLCOMMERZ_STORE_ID='test';process.env.SSLCOMMERZ_STORE_PASSWORD='test';process.env.API_BASE_URL='https://api.example.test';});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();delete process.env.SSLCOMMERZ_STORE_ID;delete process.env.SSLCOMMERZ_STORE_PASSWORD;delete process.env.API_BASE_URL;});
function auth(role:string){vi.spyOn(User,'findById').mockResolvedValue({_id:id,role,status:'active'} as never);}
function refund(item:any){vi.spyOn(Refund,'findById').mockReturnValue({select:vi.fn().mockResolvedValue(item)} as never);}
function gateway(data:unknown){vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>data}));}
describe('refund safety with mocked gateway',()=>{
  it('does not accept patient refund initiation or unsupported partial amount',async()=>{
    auth('User');expect((await request(app).post('/api/refunds').set('Authorization',token).send({paymentId:refundId,reason:'test'})).status).toBe(403);
  });
  it('rejects partial refund amounts instead of assuming support',async()=>{
    auth('Admin');expect((await request(app).post('/api/refunds').set('Authorization',token).send({paymentId:refundId,reason:'test',amount:1})).status).toBe(400);
  });
  it('never settles a refund when the provider returns a different reference',async()=>{
    auth('Admin');refund({_id:refundId,status:'processing',gatewayReference:'expected'});gateway({APIConnect:'DONE',refund_ref_id:'other',status:'refunded'});
    const start=vi.spyOn(mongoose,'startSession');const r=await request(app).post(`/api/refunds/${refundId}/sync`).set('Authorization',token);
    expect(r.status).toBe(502);expect(start).not.toHaveBeenCalled();
  });
  it('leaves an unknown or missing reference for manual review',async()=>{
    auth('Admin');refund({_id:refundId,status:'unknown'});
    const start=vi.spyOn(mongoose,'startSession');expect((await request(app).post(`/api/refunds/${refundId}/sync`).set('Authorization',token)).status).toBe(409);expect(start).not.toHaveBeenCalled();
  });
  it('keeps a matching provider processing response pending',async()=>{
    auth('Admin');refund({_id:refundId,status:'processing',gatewayReference:'expected'});gateway({APIConnect:'DONE',refund_ref_id:'expected',status:'processing'});
    const start=vi.spyOn(mongoose,'startSession');const r=await request(app).post(`/api/refunds/${refundId}/sync`).set('Authorization',token);
    expect(r.status).toBe(200);expect(r.body.data.status).toBe('processing');expect(start).not.toHaveBeenCalled();
  });
  it('settles only a matching confirmed refund in a database transaction',async()=>{
    auth('Admin');refund({_id:refundId,status:'processing',gatewayReference:'expected'});gateway({APIConnect:'DONE',refund_ref_id:'expected',status:'refunded'});
    const session={withTransaction:async(fn:()=>Promise<void>)=>fn(),endSession:vi.fn()};vi.spyOn(mongoose,'startSession').mockResolvedValue(session as never);
    vi.spyOn(Refund,'findOneAndUpdate').mockResolvedValue({_id:refundId,appointment:'appt'} as never);
    vi.spyOn(Appointment,'findOneAndUpdate').mockResolvedValue({slot:'slot'} as never);
    vi.spyOn(Slot,'updateOne').mockResolvedValue({modifiedCount:1} as never);
    const r=await request(app).post(`/api/refunds/${refundId}/sync`).set('Authorization',token);
    expect(r.status).toBe(200);expect(r.body.data.status).toBe('refunded');expect(session.endSession).toHaveBeenCalled();
  });
});
