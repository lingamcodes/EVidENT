import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { supabase } from './supabase';

/**
 * Push notifications (Expo Push). The phone gets a token from Expo and saves it with
 * register_push_token; the database then sends every new notification to it
 * (migration 20261221150000). Only in our own builds on a real phone: Expo Go can't
 * receive them, so everything here does nothing there.
 */
type NotificationsLib = typeof import('expo-notifications');

const lib: NotificationsLib | null =
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient || !Device.isDevice
    ? null
    : require('expo-notifications');

/** Can this copy of the app get push notifications at all? */
export const pushSupported = !!lib;

/** "off" once you've turned them off in Settings on this phone. */
const PREF_KEY = 'push-pref';
/** The token this phone last saved, so it can be removed on sign-out. */
const TOKEN_KEY = 'push-token';

// Show notifications that arrive while the app is open, without a sound.
lib?.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

async function saveToken(): Promise<boolean> {
  if (!lib) return false;
  if (Platform.OS === 'android') {
    await lib.setNotificationChannelAsync('default', {
      name: 'Evlore',
      importance: lib.AndroidImportance.DEFAULT,
    });
  }
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  const { data: token } = await lib.getExpoPushTokenAsync({ projectId });
  const { error } = await supabase.rpc('register_push_token', {
    p_token: token,
    p_platform: Platform.OS === 'ios' ? 'ios' : 'android',
  });
  if (error) throw error;
  await AsyncStorage.setItem(TOKEN_KEY, token);
  return true;
}

/** Is push on for this phone (allowed by the phone, and not switched off in Settings)? */
export async function pushEnabled(): Promise<boolean> {
  if (!lib) return false;
  const [{ status }, pref] = await Promise.all([lib.getPermissionsAsync(), AsyncStorage.getItem(PREF_KEY)]);
  return status === 'granted' && pref !== 'off';
}

/**
 * Settings switch on: asks the phone's permission if needed. Returns false if the phone
 * said no (then it can only be changed in the phone's Settings).
 */
export async function turnOnPush(): Promise<boolean> {
  if (!lib) return false;
  let { status } = await lib.getPermissionsAsync();
  if (status !== 'granted') ({ status } = await lib.requestPermissionsAsync());
  if (status !== 'granted') return false;
  await AsyncStorage.removeItem(PREF_KEY);
  return saveToken();
}

/** Settings switch off, and sign-out: this phone stops getting your notifications. */
export async function turnOffPush(remember = true) {
  if (remember) await AsyncStorage.setItem(PREF_KEY, 'off');
  const token = await AsyncStorage.getItem(TOKEN_KEY);
  if (token) {
    await supabase.rpc('unregister_push_token', { p_token: token });
    await AsyncStorage.removeItem(TOKEN_KEY);
  }
}

/**
 * Once signed in and onboarded: asks once (the phone's own prompt) unless switched off
 * here, and re-saves the token on every launch (tokens can change; it also keeps it
 * from being cleaned up). Opening a notification goes to its event, or the bell screen.
 */
export function usePushNotifications(signedInUserId: string | null | undefined) {
  useEffect(() => {
    if (!lib || !signedInUserId) return;
    (async () => {
      if ((await AsyncStorage.getItem(PREF_KEY)) === 'off') return;
      let { status, canAskAgain } = await lib.getPermissionsAsync();
      if (status !== 'granted' && canAskAgain) ({ status } = await lib.requestPermissionsAsync());
      if (status === 'granted') await saveToken();
    })().catch(() => {});
  }, [signedInUserId]);

  useEffect(() => {
    if (!lib || !signedInUserId) return;
    const open = (data: Record<string, unknown> | undefined) => {
      const eventId = typeof data?.eventId === 'string' ? data.eventId : null;
      router.push(eventId ? `/events/${eventId}` : '/notifications');
    };
    // Opened from a notification while the app was closed.
    const last = lib.getLastNotificationResponse();
    if (last) {
      open(last.notification.request.content.data);
      lib.clearLastNotificationResponse();
    }
    const sub = lib.addNotificationResponseReceivedListener((r) => open(r.notification.request.content.data));
    return () => sub.remove();
  }, [signedInUserId]);
}
