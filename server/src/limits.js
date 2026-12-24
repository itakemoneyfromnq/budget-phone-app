// Limits how often one phone, person or network address can call the server.
// Counts are kept in memory, so they reset when the server restarts.
import { isIPv6 } from 'node:net';

let warned = false;

// Render puts its own proxies (and Cloudflare) in front of the server, so the connection's address is
// a proxy's, shared by everyone. Cloudflare sets CF-Connecting-IP itself and replaces any value the
// caller sends. Elsewhere anyone could make that header up, so it's only believed on Render.
export function clientAddress(req) {
  let ip = req.ip || '';
  if (process.env.RENDER) {
    const real = req.get('cf-connecting-ip');
    if (real) ip = real;
    else if (!warned) {
      warned = true;
      console.warn('No CF-Connecting-IP header: request limits are shared by everyone behind the same proxy.');
    }
  }
  return networkOf(ip.trim());
}

// One home or phone gets a whole IPv6 /64 block, so its many addresses count as one.
function networkOf(ip) {
  const v4 = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (v4) return v4[1];
  if (!isIPv6(ip)) return ip;
  const [head, tail] = ip.split('%')[0].split('::');
  const start = head ? head.split(':') : [];
  const end = tail ? tail.split(':') : [];
  const groups = tail === undefined ? start : [...start, ...Array(Math.max(0, 8 - start.length - end.length)).fill('0'), ...end];
  return groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':') + '::/64';
}

/** Express middleware: at most `max` calls per `minutes` for each key. */
export function limit({ max, minutes, key = clientAddress, message = 'Too many requests. Wait a few minutes and try again.' }) {
  const windowMs = minutes * 60_000;
  const windows = new Map(); // key -> { count, ends }
  let nextSweep = 0;
  return (req, res, next) => {
    const now = Date.now();
    if (now >= nextSweep) {
      for (const [k, w] of windows) if (w.ends <= now) windows.delete(k);
      nextSweep = now + windowMs;
    }
    const k = key(req);
    let w = windows.get(k);
    if (!w || w.ends <= now) windows.set(k, w = { count: 0, ends: now + windowMs });
    if (w.count >= max) {
      res.set('Retry-After', String(Math.ceil((w.ends - now) / 1000)));
      return res.status(429).json({ error: message });
    }
    w.count++;
    next();
  };
}
