import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { api } from './api';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

// Asks permission once and sends this phone's push address to the server.
// Returns a short reason when notifications can't be turned on.
export async function registerForPush(): Promise<string | null> {
  if (Platform.OS === 'web') return 'Phone notifications work in the phone app, not the web preview.';
  if (!Device.isDevice) return 'Notifications need a real phone, not a simulator.';
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('budget-alerts', {
      name: 'Budget alerts',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return 'Notifications are turned off for this app in your phone settings.';
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return 'Set up an EAS project first (see the README) so the phone can get a push address.';
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  await api('POST', '/api/push-token', { token: data });
  return null;
}
