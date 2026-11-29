import { next } from '@vercel/functions';
import { timingSafeEqual } from 'node:crypto';

/**
 * Vercel Routing Middleware: asks for a username and password (HTTP Basic auth)
 * before the site or the API answers. Keeps the deploy personal, which the
 * IsThereAnyDeal terms allow, and stops strangers spending the API key's quota.
 *
 * Credentials come from SITE_USER and SITE_PASSWORD in the Vercel project's
 * environment variables. Without them the site stays closed.
 */
/** Says only "the API booted"; no prices, no upstream calls. */
const PUBLIC_PATHS = new Set(['/api/health']);

export default function proxy(request: Request): Response {
  if (PUBLIC_PATHS.has(new URL(request.url).pathname)) return next();

  const user = process.env.SITE_USER;
  const password = process.env.SITE_PASSWORD;
  if (!user || !password) {
    return new Response('Defina SITE_USER e SITE_PASSWORD nas variáveis de ambiente da Vercel.', { status: 503 });
  }

  if (sameText(request.headers.get('authorization') ?? '', basicHeader(user, password))) return next();

  return new Response('Login necessário.', {
    status: 401,
    headers: { 'WWW-Authenticate': 'Basic realm="Vale a Promo", charset="UTF-8"' },
  });
}

function basicHeader(user: string, password: string): string {
  return `Basic ${Buffer.from(`${user}:${password}`, 'utf8').toString('base64')}`;
}

/** Compares in constant time so the password can't be guessed from response timing. */
function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
