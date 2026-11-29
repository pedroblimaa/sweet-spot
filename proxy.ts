import { next } from '@vercel/functions';
import { timingSafeEqual } from 'node:crypto';

/**
 * Vercel Routing Middleware: asks for a username and password (HTTP Basic auth)
 * before the site or the API answers. Keeps the deploy personal, which the
 * IsThereAnyDeal terms allow, and stops strangers spending the API key's quota.
 *
 * Logins come from the Vercel project's environment variables:
 * - SITE_USER and SITE_PASSWORD: the owner's login;
 * - SITE_USERS (optional): more logins, as "user:password,user2:password2".
 * Without any login the site stays closed.
 */
/** Says only "the API booted"; no prices, no upstream calls. */
const PUBLIC_PATHS = new Set(['/api/health']);

export default function proxy(request: Request): Response {
  if (PUBLIC_PATHS.has(new URL(request.url).pathname)) return next();

  const logins = allowedLogins(process.env);
  if (logins.length === 0) {
    return new Response('Defina SITE_USER e SITE_PASSWORD nas variáveis de ambiente da Vercel.', { status: 503 });
  }

  const sent = request.headers.get('authorization') ?? '';
  // Check every login, without stopping early, so timing says nothing about which one matched.
  const allowed = logins.reduce((found, { user, password }) => sameText(sent, basicHeader(user, password)) || found, false);
  if (allowed) return next();

  return new Response('Login necessário.', {
    status: 401,
    headers: { 'WWW-Authenticate': 'Basic realm="Sweet Spot", charset="UTF-8"' },
  });
}

interface Login {
  user: string;
  password: string;
}

function allowedLogins(env: Record<string, string | undefined>): Login[] {
  const logins: Login[] = [];
  if (env.SITE_USER && env.SITE_PASSWORD) logins.push({ user: env.SITE_USER, password: env.SITE_PASSWORD });

  for (const entry of (env.SITE_USERS ?? '').split(',')) {
    const colon = entry.indexOf(':');
    const user = entry.slice(0, colon).trim();
    const password = entry.slice(colon + 1).trim();
    if (colon > 0 && user && password) logins.push({ user, password });
  }
  return logins;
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
