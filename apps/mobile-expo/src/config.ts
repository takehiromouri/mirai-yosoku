import { Platform } from 'react-native';

function fallbackBaseUrl() {
  if (Platform.OS === 'web') {
    return 'http://127.0.0.1:3100';
  }
  return 'http://10.0.2.2:3100';
}

export const MOBILE_API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL ?? fallbackBaseUrl();
export const MOBILE_APP_VERSION = process.env.EXPO_PUBLIC_APP_VERSION ?? '0.1.0';
