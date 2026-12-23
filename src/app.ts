import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { authRoutes } from './modules/auth/routes';
import { userRoutes } from './modules/users/routes';
import { auditRoutes } from './modules/audit/routes';
import { refundRoutes } from './modules/refunds/routes';
import { aiRoutes } from './modules/ai/routes';
import { aiHistoryRoutes } from './modules/ai/history';
import { paymentRoutes } from './modules/payments/routes';
import { analyticsRoutes } from './modules/analytics/routes';
import { recordRoutes } from './modules/records/routes';
import { prescriptionRoutes } from './modules/prescriptions/routes';
import { reviewRoutes } from './modules/reviews/routes';
import { slotRoutes } from './modules/slots/routes';
import { appointmentRoutes } from './modules/appointments/routes';
import { contactRoutes } from './modules/contact/routes';
import { doctorRoutes } from './modules/doctors/routes';
import { departmentRoutes } from './modules/departments/routes';
import { clinicRoutes } from './modules/clinics/routes';
import { wishlistRoutes } from './modules/wishlist/routes';
import { adminRoutes } from './modules/admin/routes';
import { errorHandler } from './utils/http';

export const app = express();
app.disable('x-powered-by');
// Render supplies one trusted reverse proxy; do not trust arbitrary forwarded headers locally.
if (env.NODE_ENV === 'production') app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin: env.CLIENT_URL, methods: ['GET','POST','PATCH','DELETE'], allowedHeaders: ['Content-Type','Authorization'] }));
app.use(express.json({ limit: '32kb' }));
app.use('/api/payments', express.urlencoded({ extended: false, limit: '32kb' }));
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false }));
app.use('/docs', swaggerUi.serve, swaggerUi.setup(JSON.parse(readFileSync(resolve(process.cwd(), 'docs/openapi.json'), 'utf8'))));
app.get('/health', (_req, res) => res.json({ success: true, message: 'OK', data: null }));
app.get('/ready', async (_req, res) => {
  try {
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) throw new Error('Database disconnected');
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([mongoose.connection.db.admin().ping(), new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new Error('Readiness timeout')), 3000); })]);
    } finally { if (timer) clearTimeout(timer); }
    return res.json({ success: true, message: 'Ready', data: null });
  } catch { return res.status(503).json({ success: false, message: 'Database unavailable' }); }
});
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false }), authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/ai/history', aiHistoryRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/refunds', refundRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/records', recordRoutes);
app.use('/api/prescriptions', prescriptionRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/slots', slotRoutes);
app.use('/api/appointments', appointmentRoutes);
app.use('/api/doctors', doctorRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/clinics', clinicRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/wishlist', wishlistRoutes);
app.use((_req, res) => res.status(404).json({ success: false, message: 'Route not found' }));
app.use(errorHandler);
