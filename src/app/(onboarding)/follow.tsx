import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Button, Chevron, IconButton, PersonRow, Screen, StepProgress, Text } from '@/components';
import { onboardingRedirect, useAuth } from '@/lib/auth';
import { follow, relationButton, unfollow, type Relation } from '@/lib/profiles';
import { supabase } from '@/lib/supabase';
import { spacing } from '@/theme/tokens';

type Org = { id: string; name: string; username: string | null; avatar_url: string | null; bio: string | null };

/** Onboarding 3 of 3 (design 10c): follow a few clubs so Home isn't empty. Verified orgs only, like Explore. */
export default function FollowStep() {
  const { session, profile, refreshProfile } = useAuth();
  const userId = session?.user.id;

  const [orgs, setOrgs] = useState<Org[] | null>(null);
  const [relations, setRelations] = useState<Record<string, Relation>>({});
  const [pending, setPending] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!userId) return;
    supabase.rpc('get_suggested_orgs', { p_limit: 50 }).then(({ data }) => setOrgs(data ?? []));
  }, [userId]);

  const toggle = async (orgId: string) => {
    if (!userId) return;
    setPending(orgId);
    setError(undefined);
    const asked = relations[orgId] === 'following' || relations[orgId] === 'requested';
    try {
      // A private org answers 'requested': it accepts followers itself.
      const relation = await (asked ? unfollow(orgId) : follow(orgId));
      setRelations((r) => ({ ...r, [orgId]: relation }));
    } catch (e) {
      return setError(e instanceof Error ? e.message : 'Could not update.');
    } finally {
      setPending(null);
    }
  };

  // Marking onboarding done flips the root navigator over to the app.
  const finish = async () => {
    if (!userId) return;
    setFinishing(true);
    const { error: updateError } = await supabase
      .from('users')
      .update({ onboarded_at: new Date().toISOString() })
      .eq('id', userId);
    if (updateError) {
      setFinishing(false);
      // The server refuses to finish without step 1's Terms tick: take them back to it.
      if (/Terms/.test(updateError.message)) {
        await refreshProfile();
        return router.replace('/account');
      }
      return setError(updateError.message);
    }
    await refreshProfile();
  };


  // The step before. Goes there even when this step was opened directly (no history).
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/profile'));

  // Every sign-up does the steps in order (see _layout.tsx).
  const goTo = onboardingRedirect('follow', profile);
  if (goTo) return <Redirect href={goTo} />;

  return (
    <Screen>
      <IconButton icon={<Chevron direction="left" />} onPress={goBack} accessibilityLabel="Back" variant="ghost" />
      <StepProgress total={3} current={3} />
      <View style={{ gap: spacing.xs }}>
        <Text variant="eyebrow">Step 3 of 3</Text>
        <Text variant="title">Follow a few clubs</Text>
        <Text variant="body" tone="muted">Their events show up on your home feed.</Text>
      </View>

      <View style={{ gap: spacing.lg }}>
        {orgs === null && <Text variant="small" tone="muted">Loading clubs…</Text>}
        {orgs?.length === 0 && (
          <Text variant="body" tone="muted">No clubs on Evlore yet. You can follow them later from their profiles.</Text>
        )}
        {orgs?.map((org) => (
          <PersonRow
            key={org.id}
            name={org.name}
            avatarUrl={org.avatar_url}
            subtitle={org.bio ?? (org.username ? `@${org.username}` : undefined)}
            action={
              <Button
                {...relationButton(relations[org.id] ?? 'none', 'org')}
                size="sm"
                loading={pending === org.id}
                onPress={() => toggle(org.id)}
              />
            }
          />
        ))}
      </View>

      {error && <Text variant="small" tone="danger">{error}</Text>}
      <Button label="Start exploring" onPress={finish} loading={finishing} fullWidth />
      {!Object.values(relations).some((r) => r === 'following' || r === 'requested') && <Button label="Skip for now" variant="ghost" onPress={finish} />}
      <Button label="Back" variant="outline" onPress={goBack} fullWidth />
    </Screen>
  );
}
