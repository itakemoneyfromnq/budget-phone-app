// Checks that a webhook really came from Plaid (signed JWT in the Plaid-Verification header).
// https://plaid.com/docs/api/webhooks/webhook-verification/
import { createHash, createPublicKey, verify } from 'node:crypto';

const keyCache = new Map();
const b64 = (s) => Buffer.from(s, 'base64url');

export async function verifyPlaidWebhook(jwt, rawBody, fetchKey) {
  if (!jwt) return false;
  const [h, p, sig] = jwt.split('.');
  if (!h || !p || !sig) return false;
  const header = JSON.parse(b64(h).toString());
  if (header.alg !== 'ES256' || !header.kid) return false;
  let jwk = keyCache.get(header.kid);
  if (!jwk) {
    jwk = await fetchKey(header.kid);
    if (!jwk) return false;
    keyCache.set(header.kid, jwk);
  }
  if (jwk.expired_at) return false;
  const ok = verify('sha256', Buffer.from(`${h}.${p}`), { key: createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, b64(sig));
  if (!ok) return false;
  const claims = JSON.parse(b64(p).toString());
  if (Math.abs(Date.now() / 1000 - claims.iat) > 5 * 60) return false;
  const bodyHash = createHash('sha256').update(rawBody).digest('hex');
  return bodyHash === claims.request_body_sha256;
}
