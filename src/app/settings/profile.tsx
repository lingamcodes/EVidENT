import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Avatar, Button, Icon, IconButton, Input, Screen, Text } from '@/components';
import { useAuth } from '@/lib/auth';
import { pickAndUploadAvatar } from '@/lib/avatar';
import { markDataChanged } from '@/lib/freshness';
import { supabase } from '@/lib/supabase';
import { cleanInstagram, cleanLinkedIn } from '@/lib/socials';
import { cleanUsername, useUsernameCheck, usernameMessage } from '@/lib/username';
import { spacing } from '@/theme/tokens';

const BIO_MAX = 120;

/** Edit profile: photo, name, username, bio, city (same rules as onboarding), social links. */
export default function EditProfileScreen() {
  const { session, profile, refreshProfile, showNotice } = useAuth();
  const userId = session?.user.id;

  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url ?? null);
  const [name, setName] = useState(profile?.name ?? '');
  const [username, setUsername] = useState(profile?.username ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [city, setCity] = useState(profile?.city ?? '');
  const [instagram, setInstagram] = useState(profile?.instagram ?? '');
  const [linkedin, setLinkedin] = useState(profile?.linkedin ?? '');
  const [status, setStatus] = useUsernameCheck(username, userId, profile?.username);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  const isOrg = profile?.account_type === 'org';
  const instagramHandle = cleanInstagram(instagram);
  const linkedinUrl = cleanLinkedIn(linkedin, isOrg);
  const ready =
    name.trim().length > 0 && status === 'available' && !uploading
    && instagramHandle !== undefined && linkedinUrl !== undefined;
  const message = usernameMessage[status];

  const changePhoto = async () => {
    if (!userId) return;
    setUploading(true);
    setError(undefined);
    try {
      const url = await pickAndUploadAvatar(userId);
      if (url) {
        const { error: e } = await supabase.from('users').update({ avatar_url: url }).eq('id', userId);
        if (e) throw e;
        setAvatarUrl(url);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not upload that photo.');
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    if (!userId) return;
    setSaving(true);
    setError(undefined);
    const { error: e } = await supabase
      .from('users')
      .update({
        name: name.trim(),
        username,
        bio: bio.trim() || null,
        city: city.trim() || null,
        instagram: instagramHandle,
        linkedin: linkedinUrl,
      })
      .eq('id', userId);
    setSaving(false);
    if (e) {
      if (e.code === '23505') setStatus('taken');
      else setError(e.message);
      return;
    }
    markDataChanged();
    await refreshProfile();
    showNotice('Profile saved.');
    router.back();
  };

  return (
    <Screen
      footer={
        <View style={{ flex: 1 }}>
          <Button label="Save" onPress={save} loading={saving} disabled={!ready} fullWidth />
        </View>
      }
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <IconButton
          icon={<Icon name={{ ios: 'chevron.left', android: 'chevron_left' }} size="lg" />}
          onPress={() => router.back()}
          accessibilityLabel="Back"
          variant="ghost"
        />
        <Text variant="title">Edit profile</Text>
      </View>

      <View style={{ alignItems: 'center', gap: spacing.sm }}>
        <Avatar name={name || 'You'} uri={avatarUrl} size="xxl" />
        <Button
          label={avatarUrl ? 'Change photo' : 'Add a photo'}
          variant="secondary"
          size="sm"
          onPress={changePhoto}
          loading={uploading}
        />
      </View>

      <View style={{ gap: spacing.md }}>
        <Input
          label={isOrg ? 'Organisation name' : 'Your name'}
          value={name}
          onChangeText={setName}
          autoComplete={isOrg ? 'off' : 'name'}
        />
        <Input
          label="Username"
          prefix="@"
          value={username}
          onChangeText={(v) => setUsername(cleanUsername(v))}
          autoCapitalize="none"
          autoCorrect={false}
          success={status === 'available' && username !== profile?.username ? message : undefined}
          error={status === 'invalid' || status === 'taken' ? message : undefined}
          hint={status === 'checking' ? message : undefined}
        />
        <Input
          label="One line about you"
          value={bio}
          onChangeText={setBio}
          maxLength={BIO_MAX}
          multiline
          hint={`${bio.length} / ${BIO_MAX}`}
        />
        <Input label="City" value={city} onChangeText={setCity} autoComplete="off" />
        <Input
          label="Instagram"
          prefix="@"
          value={instagram}
          onChangeText={setInstagram}
          autoCapitalize="none"
          autoCorrect={false}
          error={instagramHandle === undefined ? 'Use your Instagram username (letters, numbers, . and _).' : undefined}
          hint="Optional"
        />
        <Input
          label="LinkedIn"
          value={linkedin}
          onChangeText={setLinkedin}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          placeholder={isOrg ? 'linkedin.com/company/…' : 'linkedin.com/in/…'}
          error={linkedinUrl === undefined ? 'Paste your LinkedIn profile link.' : undefined}
          hint="Optional"
        />
      </View>

      {error && <Text variant="small" tone="danger">{error}</Text>}
    </Screen>
  );
}
