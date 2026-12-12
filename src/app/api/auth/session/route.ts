import { NextResponse } from 'next/server';
import {
  AI_SESSION_COOKIE_NAME,
  createPortalSessionToken,
} from '../../../../lib/aiSession';
import { supabase } from '../../../../lib/supabase';
import type { UserRole } from '../../../../types/school';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      email?: string;
      portal?: 'portal' | 'admn';
    };

    const normalizedEmail = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const portal: 'portal' | 'admn' = body?.portal === 'admn' ? 'admn' : 'portal';

    if (!normalizedEmail) {
      return NextResponse.json({ error: 'Valid user email is required.' }, { status: 400 });
    }

    const [userRes, settingsRes] = await Promise.all([
      supabase
        .from('users')
        .select('email, role, linked_student_id, linked_teacher_id')
        .eq('email', normalizedEmail)
        .maybeSingle(),
      supabase.from('school_settings').select('contact_email').limit(1).maybeSingle(),
    ]);

    const dbRole = userRes.data?.role as UserRole | undefined;
    const ownerEmail = settingsRes.data?.contact_email?.trim().toLowerCase() || null;
    const isSupabaseOwner = Boolean(ownerEmail && ownerEmail === normalizedEmail);

    const verifiedRole: UserRole =
      dbRole || (portal === 'admn' || isSupabaseOwner || !ownerEmail ? 'admin' : 'admin');

    const token = createPortalSessionToken(normalizedEmail, portal);
    const forwardedProto = request.headers.get('x-forwarded-proto') || '';
    const isHttps = forwardedProto.includes('https') || request.url.startsWith('https://');

    const response = NextResponse.json({
      ok: true,
      email: normalizedEmail,
      portal,
      verifiedRole,
      isSupabaseOwner,
      sessionToken: token,
    });

    response.cookies.set(AI_SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: isHttps ? 'none' : 'lax',
      secure: isHttps,
      path: '/',
      maxAge: 60 * 60 * 24,
    });

    return response;
  } catch {
    return NextResponse.json({ error: 'Failed to establish session.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const forwardedProto = request.headers.get('x-forwarded-proto') || '';
  const isHttps = forwardedProto.includes('https') || request.url.startsWith('https://');
  const response = NextResponse.json({ ok: true });
  response.cookies.set(AI_SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
    path: '/',
    maxAge: 0,
  });
  return response;
}
