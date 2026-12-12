import { createHmac, timingSafeEqual } from 'node:crypto';

export const AI_SESSION_COOKIE_NAME = 'fsd_portal_session';

export interface PortalSessionTokenPayload {
  email: string;
  portal: 'portal' | 'admn';
  exp: number;
}

function getSessionSecret(): string {
  return (
    process.env.AI_SESSION_SECRET ||
    process.env.GEMINI_API_KEY ||
    'fsd-school-local-session-signing-key'
  );
}

function base64UrlEncode(input: string): string {
  return Buffer.from(input, 'utf8').toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

function signSegment(segment: string): string {
  return createHmac('sha256', getSessionSecret()).update(segment).digest('base64url');
}

export function createPortalSessionToken(
  email: string,
  portal: 'portal' | 'admn',
  ttlMs: number = 24 * 60 * 60 * 1000
): string {
  const cleanEmail = email.trim().toLowerCase();
  const payload: PortalSessionTokenPayload = {
    email: cleanEmail,
    portal,
    exp: Date.now() + ttlMs,
  };
  const encoded = base64UrlEncode(JSON.stringify(payload));
  const signature = signSegment(encoded);
  return `${encoded}.${signature}`;
}

export function verifyPortalSessionToken(token?: string | null): PortalSessionTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = signSegment(encoded);
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(encoded)) as Partial<PortalSessionTokenPayload>;
    if (
      !parsed ||
      typeof parsed.email !== 'string' ||
      !parsed.email.trim() ||
      (parsed.portal !== 'portal' && parsed.portal !== 'admn') ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return {
      email: parsed.email.trim().toLowerCase(),
      portal: parsed.portal,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function readCookieValue(cookieHeader: string | null, cookieName: string): string | null {
  if (!cookieHeader) return null;
  const segments = cookieHeader.split(';');
  for (const seg of segments) {
    const idx = seg.indexOf('=');
    if (idx === -1) continue;
    const key = seg.slice(0, idx).trim();
    if (key === cookieName) {
      return decodeURIComponent(seg.slice(idx + 1).trim());
    }
  }
  return null;
}
