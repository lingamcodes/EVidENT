import { useState } from 'react';

import { discardUnfinishedAccount } from '@/lib/account';
import { signOut, useAuth } from '@/lib/auth';
import { Button } from '../Button';
import { Dialog } from '../Dialog';

/**
 * "Not you? Sign out" during onboarding. The account isn't finished yet, so signing out
 * deletes it (and anything added in the steps so far): the next sign-in starts from scratch.
 * An account that has finished onboarding is only signed out, never deleted.
 */
export function StartOverButton() {
  const { session, profile } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const confirm = async () => {
    setBusy(true);
    setError(undefined);
    try {
      if (session && profile && !profile.onboarded_at) await discardUnfinishedAccount(session.user.id);
      else await signOut();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not sign out. Try again.');
      setBusy(false);
    }
  };

  return (
    <>
      <Button label="Not you? Sign out" variant="ghost" onPress={() => setOpen(true)} />
      <Dialog
        visible={open}
        onClose={() => !busy && setOpen(false)}
        title="Sign out and start over?"
        message={error ?? "This account isn't finished, so it will be deleted. Signing in again starts from the beginning."}
        actions={
          <>
            <Button label="Cancel" variant="secondary" size="sm" onPress={() => setOpen(false)} disabled={busy} />
            <Button label="Sign out" variant="danger" size="sm" onPress={confirm} loading={busy} />
          </>
        }
      />
    </>
  );
}
