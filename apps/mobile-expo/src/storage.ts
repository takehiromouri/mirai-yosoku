import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

const SESSION_KEY = 'mirai.mobile.session';
const DEVICE_ID_KEY = 'mirai.mobile.device_id';

async function setItem(key: string, value: string) {
  if (Platform.OS === 'web') {
    await AsyncStorage.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function getItem(key: string) {
  if (Platform.OS === 'web') {
    return AsyncStorage.getItem(key);
  }
  return SecureStore.getItemAsync(key);
}

async function removeItem(key: string) {
  if (Platform.OS === 'web') {
    await AsyncStorage.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export const sessionStorage = {
  async save(sessionJson: string) {
    await setItem(SESSION_KEY, sessionJson);
  },
  async load() {
    return getItem(SESSION_KEY);
  },
  async clear() {
    await removeItem(SESSION_KEY);
  }
};

export const deviceStorage = {
  async save(deviceId: string) {
    await setItem(DEVICE_ID_KEY, deviceId);
  },
  async load() {
    return getItem(DEVICE_ID_KEY);
  }
};
