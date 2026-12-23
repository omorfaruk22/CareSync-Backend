import { NextFunction, Request, RequestHandler, Response } from 'express';
import { ZodError } from 'zod';
export class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }
export const asyncHandler = (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler => (req, res, next) => { Promise.resolve(fn(req, res, next)).catch(next); };
export const errorHandler = (err: any, _req: Request, res: Response, _next: NextFunction) => {
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ success: false, message: 'Invalid JSON' });
  if (err?.type === 'entity.too.large') return res.status(413).json({ success: false, message: 'Request too large' });
  if (err instanceof ZodError) return res.status(400).json({ success: false, message: 'Invalid request', errors: err.flatten() });
  if (err instanceof HttpError) return res.status(err.status).json({ success: false, message: err.message });
  // Commit outcomes can be uncertain: never advise an automatic payment retry.
  if (typeof err?.hasErrorLabel === 'function' && err.hasErrorLabel('UnknownTransactionCommitResult')) return res.status(503).json({ success: false, message: 'Transaction outcome is uncertain; check status before retrying' });
  if ((typeof err?.hasErrorLabel === 'function' && err.hasErrorLabel('TransientTransactionError')) || err?.code === 112) return res.status(409).json({ success: false, message: 'Concurrent update conflict; refresh status before retrying' });
  if (err?.code === 11000) return res.status(409).json({ success: false, message: 'A record with that value already exists' });
  if (err?.name === 'CastError' || err?.name === 'ValidationError') return res.status(400).json({ success: false, message: 'Invalid input' });
  console.error(err);
  return res.status(500).json({ success: false, message: 'Internal server error' });
};
export const ok = (res: Response, data: unknown, message = 'Success', status = 200) => res.status(status).json({ success: true, message, data });
