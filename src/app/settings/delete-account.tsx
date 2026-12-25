import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Chevron, Icon, IconButton, Input, Screen, Text } from '@/components';
import { deleteMyAccount, revokeApple, usesApple } from '@/lib/account';
import { useAuth } from '@/lib/auth';
import { spacing } from '@/theme/tokens';

const CONFIRM_WORD = 'DELETE';

/** Permanently delete the account (App Store requirement). Type DELETE to confirm. */
export default function DeleteAccountScreen() {
  const { session } = useAuth();
  const [typed, setTyped] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string>();

  const remove = async () => {
    if (!session) return;
    setDeleting(true);
    setError(undefined);
    try {
      // Signed in with Apple: confirm with Apple first so Evlore's access is revoked too.
      if (usesApple(session.user) && !(await revokeApple())) {
        setError('Confirm with Apple to delete your account.');
        setDeleting(false);
        return;
      }
      // Ends by signing out, which takes the app back to the welcome screen.
      await deleteMyAccount(session.user.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete your account.');
      setDeleting(false);
    }
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <IconButton
          icon={<Chevron direction="left" />}
          onPress={() => router.back()}
          accessibilityLabel="Back"
          variant="ghost"
        />
        <Text variant="title">Delete account</Text>
      </View>

      <Card tone="sunken">
        <View style={{ gap: spacing.sm }}>
          <Text variant="bodyStrong">This can't be undone. Deleting your account permanently removes:</Text>
          <Text variant="body" tone="strong">• Your profile and photos</Text>
          <Text variant="body" tone="strong">• Events you host (your guests lose them too)</Text>
          <Text variant="body" tone="strong">• Your RSVPs and questionnaire answers</Text>
          <Text variant="body" tone="strong">• Your friends, who you follow, and invites you sent</Text>
        </View>
      </Card>

      <Input
        label={`Type ${CONFIRM_WORD} to confirm`}
        value={typed}
        onChangeText={setTyped}
        autoCapitalize="characters"
        autoCorrect={false}
      />
      {error && <Text variant="small" tone="danger">{error}</Text>}
      <Button
        label="Delete my account"
        variant="danger"
        onPress={remove}
        loading={deleting}
        disabled={typed.trim() !== CONFIRM_WORD}
        fullWidth
      />
    </Screen>
  );
}
