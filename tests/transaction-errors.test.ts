import { describe, expect, it, vi } from 'vitest';
import { errorHandler } from '../src/utils/http';
function response() { const res: any = {}; res.status = vi.fn().mockReturnValue(res); res.json = vi.fn().mockReturnValue(res); return res; }
describe('transaction error handling', () => {
  it('returns an uncertain outcome without recommending a blind retry', () => {
    const res = response(); const err = { hasErrorLabel: (label: string) => label === 'UnknownTransactionCommitResult' };
    errorHandler(err, {} as never, res, vi.fn()); expect(res.status).toHaveBeenCalledWith(503); expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringMatching(/uncertain.*check status/i) }));
  });
  it('reports a transaction conflict without leaking details', () => {
    const res = response(); errorHandler({ code: 112, message: 'sensitive' }, {} as never, res, vi.fn());
    expect(res.status).toHaveBeenCalledWith(409); expect(JSON.stringify(res.json.mock.calls)).not.toContain('sensitive');
  });
});
