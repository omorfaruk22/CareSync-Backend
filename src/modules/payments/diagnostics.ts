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
