import type { Session } from '@supabase/supabase-js';
import * as AppleAuthentication from 'expo-apple-authentication';
import { makeRedirectUri } from 'expo-auth-session';
import { clearHomeCache } from './homeCache';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import type { Database } from './database.types';
import { turnOffPush } from './push';
import { supabase } from './supabase';
import { getQueryParams } from './urlParams';

WebBrowser.maybeCompleteAuthSession();

export type Profile = Database['public']['Tables']['users']['Row'];

type AuthState = {
  session: Session | null;
  profile: Profile | null;
  /** True until the stored session and the profile row have been loaded. */
  loading: boolean;
  /** True after opening a password-reset link, until a new password is saved. */
  passwordRecovery: boolean;
  refreshProfile: () => Promise<void>;
  finishPasswordRecovery: () => void;
  /** Short message shown as a toast over whatever screen is open (e.g. after Google sign-in). */
  notice: string | null;
  showNotice: (message: string) => void;
  dismissNotice: () => void;
  /** Invite code from a link opened before signing in; reopened once in the app. */
  pendingInvite: string | null;
  clearPendingInvite: () => void;
};

const AuthContext = createContext<AuthState | null>(null);

/** Where Supabase sends people back after Google, email confirmation and password reset. */
const redirectTo = () => makeRedirectUri();

/** Turns the tokens in a Supabase redirect URL into a signed-in session. */
async function createSessionFromUrl(url: string) {
  const { params, errorCode } = getQueryParams(url);
  if (errorCode) throw suspendedOr(Object.assign(new Error(params.error_description ?? errorCode), { code: errorCode }));

  const { access_token, refresh_token } = params;
  if (!access_token || !refresh_token) return null;

  const { data, error } = await supabase.auth.setSession({ access_token, refresh_token });
  if (error) throw error;
  return { session: data.session, isRecovery: params.type === 'recovery' };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  // Which account the profile was loaded for (undefined = none yet). Comparing it with
  // the session's user means a new sign-in counts as loading from its first render —
  // otherwise the router briefly sees "signed in, not onboarded" and redirects there.
  const [profileFor, setProfileFor] = useState<string | null | undefined>(undefined);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const dismissNotice = useCallback(() => setNotice(null), []);
  const [pendingInvite, setPendingInvite] = useState<string | null>(null);
  const clearPendingInvite = useCallback(() => setPendingInvite(null), []);
  const sessionRef = useRef<Session | null>(null);
  sessionRef.current = session;
  const url = Linking.useLinkingURL();
  const userId = session?.user.id;

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setSessionLoaded(true);
    });
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true);
      if (event === 'SIGNED_OUT') setPasswordRecovery(false);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const profileForRef = useRef(profileFor);
  profileForRef.current = profileFor;

  const refreshProfile = useCallback(async () => {
    if (!userId) {
      setProfile(null);
      setProfileFor(null);
      return;
    }
    for (let attempt = 1; ; attempt++) {
      // Own full row via RPC: other users' email/has_password aren't readable directly.
      const { data, error } = await supabase.rpc('get_my_profile').maybeSingle();
      // Ignore a late answer for an account that has since signed out / switched.
      if (sessionRef.current?.user.id !== userId) return;
      if (!error) {
        setProfile(data);
        setProfileFor(userId);
        return;
      }
      // A failed request (offline, timeout) is not "no profile": never send an existing
      // account to onboarding. Keep the profile we have; on first load keep retrying
      // (the splash stays up) until the connection is back.
      if (profileForRef.current === userId) return;
      await new Promise((resolve) => setTimeout(resolve, Math.min(attempt * 2000, 10_000)));
    }
  }, [userId]);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  // Email-confirmation and password-reset links open the app with tokens in the URL.
  useEffect(() => {
    if (!url) return;
    // Invite links need an account: remember the code until sign-in/onboarding is done.
    const invite = url.match(/invite\/([A-Za-z0-9]+)/);
    if (invite && !sessionRef.current) setPendingInvite(invite[1].toUpperCase());

    // Mark recovery before signing in, so the app never flashes Home/onboarding first.
    const isRecovery = getQueryParams(url).params.type === 'recovery';
    if (isRecovery) setPasswordRecovery(true);
    createSessionFromUrl(url).catch((e) => {
      if (isRecovery) setPasswordRecovery(false);
      // Usually an expired or already-used link.
      setNotice(
        `That link didn't work${e instanceof Error && e.message ? ` (${e.message})` : ''}. Request a new one and open it on this phone.`,
      );
    });
  }, [url]);

  const value: AuthState = {
    session,
    profile,
    loading: !sessionLoaded || (!!session && profileFor !== session.user.id),
    passwordRecovery,
    refreshProfile,
    finishPasswordRecovery: () => setPasswordRecovery(false),
    notice,
    showNotice: setNotice,
    dismissNotice,
    pendingInvite,
    clearPendingInvite,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/* ── Actions ──────────────────────────────────────────────────────────── */

export type AccountCheck = {
  exists: boolean;
  confirmed: boolean;
  has_password: boolean;
  has_google: boolean;
};

/** Does this email already have an account, and how does it sign in? */
export async function checkAccount(email: string): Promise<AccountCheck> {
  const { data, error } = await supabase.rpc('check_account', { lookup_email: email.trim() });
  if (error) throw error;
  return data as AccountCheck;
}

/** Re-sends the sign-up confirmation email for an unconfirmed account. */
export async function resendConfirmation(email: string) {
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: email.trim(),
    options: { emailRedirectTo: redirectTo() },
  });
  if (error) throw error;
}

/** Accounts older than this when Google returns are treated as existing (not just created). */
const NEW_ACCOUNT_WINDOW_MS = 60_000;

/**
 * Opens Google in a browser sheet. Resolves to 'existing' if it signed into an account
 * that was already there, 'new' if Google just created one, or null if cancelled.
 */
export async function signInWithGoogle(): Promise<'existing' | 'new' | null> {
  const returnUrl = redirectTo();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: returnUrl, skipBrowserRedirect: true },
  });
  if (error) throw error;

  const result = await WebBrowser.openAuthSessionAsync(data.url, returnUrl);
  if (result.type !== 'success') return null;

  const signedIn = await createSessionFromUrl(result.url);
  const createdAt = signedIn?.session?.user.created_at;
  if (!createdAt) return null;
  return Date.now() - new Date(createdAt).getTime() > NEW_ACCOUNT_WINDOW_MS ? 'existing' : 'new';
}

/**
 * Apple's own sign-in sheet (iPhone only). Resolves like signInWithGoogle. An Apple account
 * that shares its real email joins the existing account with that email.
 */
export async function signInWithApple(): Promise<'existing' | 'new' | null> {
  // One-time code that ties Apple's answer to this request: Apple gets the hash, Supabase checks it.
  const nonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashedNonce,
    });
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') return null;
    throw e;
  }
  if (!credential.identityToken) throw new Error('Apple sign-in failed. Try again.');

  const { data, error } = await supabase.auth.signInWithIdToken({
    provider: 'apple',
    token: credential.identityToken,
    nonce,
  });
  if (error) throw suspendedOr(error);

  // Apple gives the name only the first time, and never to Supabase: save it before
  // onboarding shows it. An account that has finished onboarding keeps its own name.
  const name = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ').trim();
  if (name) await supabase.from('users').update({ name }).eq('id', data.user.id).is('onboarded_at', null);

  return Date.now() - new Date(data.user.created_at).getTime() > NEW_ACCOUNT_WINDOW_MS ? 'existing' : 'new';
}

/** Returns true when Supabase needs the user to confirm their email first. */
export async function signUpWithEmail(name: string, email: string, password: string) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { name }, emailRedirectTo: redirectTo() },
  });
  if (error) throw error;
  return !data.session;
}

/** Onboarding step 1 is saved: name, username and the Terms tick. Steps 2 and 3 need it. */
export function stepOneDone(profile: { username: string | null; terms_accepted_at: string | null }) {
  return !!profile.username && !!profile.terms_accepted_at;
}

type OnboardingProfile = { has_password: boolean | null; username: string | null; terms_accepted_at: string | null };
type OnboardingScreen = 'create-password' | 'account' | 'profile' | 'follow';

/**
 * Where someone on this onboarding screen must go instead, or null to stay. Google / Apple
 * sign-ups set a password first; then everyone does step 1 before steps 2 and 3.
 */
export function onboardingRedirect(screen: OnboardingScreen, profile: OnboardingProfile | null) {
  if (!profile) return null; // still loading
  if (!profile.has_password) return screen === 'create-password' ? null : '/create-password';
  if (screen === 'create-password') return '/account';
  if (screen === 'account') return null;
  return stepOneDone(profile) ? null : '/account';
}

/** A banned account (back office) gets a plain message instead of "User is banned". */
function suspendedOr(error: { code?: string }) {
  return error.code === 'user_banned' ? new Error('This account has been suspended. If you think this is a mistake, email support@evlore.app.') : error;
}

export async function signInWithEmail(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw suspendedOr(error);
}

/**
 * Log in with a username: the Edge Function finds the email on the server (so nobody can
 * look up someone's email from their username) and returns a session.
 */
export async function signInWithUsername(username: string, password: string) {
  const { data, error } = await supabase.functions.invoke('sign-in-username', { body: { username, password } });
  if (error) {
    // Non-2xx: the function's own message ("Wrong username or password.", too many tries…).
    let message = 'Could not log you in.';
    try {
      const body = await (error as { context?: Response }).context?.json();
      if (body?.error) message = body.error;
    } catch {}
    throw new Error(message);
  }
  const { error: sessionError } = await supabase.auth.setSession(data as { access_token: string; refresh_token: string });
  if (sessionError) throw sessionError;
}

export async function sendPasswordReset(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: redirectTo() });
  if (error) throw error;
}

/** Adds or changes the password on the signed-in account (works for Google/Apple accounts too). */
export async function setPassword(userId: string, password: string) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
  await supabase.from('users').update({ has_password: true }).eq('id', userId);
}

export async function signOut() {
  // This phone stops getting the account's notifications (needs the session, so first).
  await turnOffPush(false).catch(() => {});
  await supabase.auth.signOut();
  // Forget the Home lists saved on this phone (src/lib/homeCache.ts).
  await clearHomeCache();
}

export const MIN_PASSWORD_LENGTH = 8;

/** Apple button behaviour (AppleSignInButton). */
export function useAppleSignIn() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const start = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await signInWithApple();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Apple sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  return { start, busy, error };
}

/** Google button behaviour shared by the welcome and log-in screens. */
export function useGoogleSignIn() {
  const { showNotice } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const start = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const outcome = await signInWithGoogle();
      if (outcome === 'existing') {
        showNotice('Welcome back! This Google email already had an Evlore account, so you are signed in to it.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  return { start, busy, error };
}
