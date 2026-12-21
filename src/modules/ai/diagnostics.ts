// Only log a whitelisted provider HTTP status, never provider messages, request
// bodies, patient symptoms, credentials, URLs, or arbitrary error properties.
export function providerFailureStatus(error: unknown): string {
  const status = typeof error === 'object' && error !== null && 'status' in error ? (error as { status?: unknown }).status : undefined;
  return typeof status === 'number' && [400, 401, 403, 404, 408, 429, 500, 502, 503, 504].includes(status) ? String(status) : 'unknown';
}
