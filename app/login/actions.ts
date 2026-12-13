'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';

/** Keys of the error texts in the `auth` section of the dictionaries. */
type AuthError = 'wrongLogin' | 'notConfirmed' | 'weakPassword' | 'tooMany' | 'generic';

export type AuthResult =
  | { status: 'signed_in'; path: string }
  | { status: 'check_email' }
  | { status: 'error'; error: AuthError };

const ERROR_TEXT: Record<string, AuthError> = {
  invalid_credentials: 'wrongLogin',
  email_not_confirmed: 'notConfirmed',
  weak_password: 'weakPassword',
  over_request_rate_limit: 'tooMany',
  over_email_send_rate_limit: 'tooMany',
};

function toFailure(error: { code?: string; message: string }): AuthResult {
  console.error('Sign-in problem:', error.code ?? error.message);
  return { status: 'error', error: ERROR_TEXT[error.code ?? ''] ?? 'generic' };
}

/** `next` is the page that asked for login. Only /home is accepted, so a link can't send people elsewhere. */
export async function login(formData: FormData, next: string | null): Promise<AuthResult> {
  const supabase = await createClient();
  if (!supabase) return { status: 'error', error: 'generic' };

  const { data, error } = await supabase.auth.signInWithPassword({
    email: String(formData.get('email') ?? '').trim(),
    password: String(formData.get('password') ?? ''),
  });
  if (error) return toFailure(error);

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', data.user.id).maybeSingle();
  revalidatePath('/');
  if (profile?.role === 'doctor') return { status: 'signed_in', path: '/doctor' };
  // Camera is the landing page; /home sends new patients on to setup
  return { status: 'signed_in', path: next === '/home' ? '/home' : '/' };
}

export async function signup(formData: FormData): Promise<AuthResult> {
  const supabase = await createClient();
  if (!supabase) return { status: 'error', error: 'generic' };

  const { data, error } = await supabase.auth.signUp({
    email: String(formData.get('email') ?? '').trim(),
    password: String(formData.get('password') ?? ''),
  });
  // Same answer as for a new email, so nobody can test which emails have an account
  if (error?.code === 'user_already_exists') return { status: 'check_email' };
  if (error) return toFailure(error);
  // No session yet means Supabase wants the email confirmed first
  if (!data.session) return { status: 'check_email' };

  revalidatePath('/');
  return { status: 'signed_in', path: '/welcome' };
}

export async function logout(): Promise<void> {
  const supabase = await createClient();
  if (supabase) {
    await supabase.auth.signOut();
  }
  revalidatePath('/');
}
