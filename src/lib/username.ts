import { useEffect, useState } from 'react';

import { supabase } from './supabase';

export type UsernameStatus = 'idle' | 'invalid' | 'checking' | 'taken' | 'available';

export const USERNAME_PATTERN = /^[a-z0-9_.]{3,20}$/;

export const usernameMessage: Record<UsernameStatus, string | undefined> = {
  idle: undefined,
  invalid: '3–20 characters: lowercase letters, numbers, _ and .',
  checking: 'Checking…',
  taken: 'That one is taken',
  available: 'Available',
};

/** Live "is this handle free?" check, debounced. Your current handle counts as available. */
export function useUsernameCheck(username: string, userId: string | undefined, current: string | null | undefined) {
  const [status, setStatus] = useState<UsernameStatus>('idle');

  useEffect(() => {
    if (!username) return setStatus('idle');
    if (!USERNAME_PATTERN.test(username)) return setStatus('invalid');
    if (username === current) return setStatus('available');
    setStatus('checking');
    const timer = setTimeout(async () => {
      const { data } = await supabase.from('users').select('id').eq('username', username).maybeSingle();
      setStatus(data && data.id !== userId ? 'taken' : 'available');
    }, 400);
    return () => clearTimeout(timer);
  }, [username, userId, current]);

  return [status, setStatus] as const;
}

/** Usernames are lowercase with no spaces. */
export const cleanUsername = (v: string) => v.toLowerCase().replace(/\s/g, '');
