/** Provider data must never be included in diagnostic output. */
export function paymentGatewayResponseKind(response: unknown): 'ok' | 'rejected' | 'invalid_response' | 'invalid_url' {
  if (!response || typeof response !== 'object') return 'invalid_response';
  const data = response as { status?: unknown; GatewayPageURL?: unknown };
  if (data.status !== 'SUCCESS') return 'rejected';
  if (typeof data.GatewayPageURL !== 'string') return 'invalid_url';
  try {
    const link = new URL(data.GatewayPageURL);
    return link.protocol === 'https:' && (link.hostname === 'sslcommerz.com' || link.hostname.endsWith('.sslcommerz.com')) ? 'ok' : 'invalid_url';
  } catch { return 'invalid_url'; }
}

const SAFE_NETWORK_CODES = new Set([
  'ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENETUNREACH',
  'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'CERT_HAS_EXPIRED', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'SELF_SIGNED_CERT_IN_CHAIN',
  'ERR_TLS_CERT_ALTNAME_INVALID',
]);
/** Never expose raw provider errors, which might include URLs, user data, or credentials. */
export function paymentNetworkErrorCode(error: unknown): string {
  if (typeof error !== 'object' || error === null) return 'unknown';
  const e = error as { name?: unknown; code?: unknown; cause?: unknown };
  if (e.name === 'TimeoutError' || e.name === 'AbortError') return 'timeout';
  const cause = typeof e.cause === 'object' && e.cause !== null ? e.cause as { code?: unknown } : undefined;
  for (const value of [e.code, cause?.code]) if (typeof value === 'string' && SAFE_NETWORK_CODES.has(value)) return value;
  return 'unknown';
}
