import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider } from '../src/session';

export default function RootLayout() {
  return (
    <SessionProvider>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerShown: false,
            animation: 'slide_from_right',
            gestureEnabled: true,
            fullScreenGestureEnabled: true,
            animationDuration: 250
          }}
        >
          <Stack.Screen name="index" />
          <Stack.Screen name="(auth)/sign-in" />
          <Stack.Screen name="(auth)/onboarding" />
          <Stack.Screen name="(auth)/phone" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="market/[id]"
            options={{
              presentation: 'card'
            }}
          />
          <Stack.Screen name="settings/[topic]" />
          <Stack.Screen name="ranking" />
          <Stack.Screen name="notifications" />
        </Stack>
      </SafeAreaProvider>
    </SessionProvider>
  );
}
