import { useEffect } from 'react';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';

import { useColorScheme } from '@/components/useColorScheme';
import { BudgetProvider, useBudget } from '@/lib/store';
import '@/lib/push';

export { ErrorBoundary } from 'expo-router';

export const unstable_settings = { anchor: '(tabs)' };

SplashScreen.preventAutoHideAsync().catch(() => {});

// Opens Settings, where the sign-in button is, when the server refuses this phone's sign-in.
function SignInLostRedirect() {
  const { signInLost } = useBudget();
  useEffect(() => { if (signInLost) router.navigate('/bank'); }, [signInLost]);
  return null;
}

export default function RootLayout() {
  const scheme = useColorScheme();
  const [loaded, fontError] = useFonts({
    'Barlow-Bold': require('../assets/fonts/Barlow-Bold.ttf'),
    'Barlow-Medium': require('../assets/fonts/Barlow-Medium.ttf'),
  });
  // If the number font can't load, open the app anyway with the phone's own font.
  const ready = loaded || !!fontError;
  useEffect(() => { if (ready) SplashScreen.hideAsync().catch(() => {}); }, [ready]);
  if (!ready) return null;
  return (
    <ThemeProvider value={scheme === 'dark' ? DarkTheme : DefaultTheme}>
      <BudgetProvider>
        <StatusBar style="light" />
        <SignInLostRedirect />
        <Stack>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        </Stack>
      </BudgetProvider>
    </ThemeProvider>
  );
}
