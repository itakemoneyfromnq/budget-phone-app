import { useEffect } from 'react';
import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';

import { useColorScheme } from '@/components/useColorScheme';
import { BudgetProvider, useBudget } from '@/lib/store';
import '@/lib/push';

export { ErrorBoundary } from 'expo-router';

export const unstable_settings = { anchor: '(tabs)' };

// Opens Settings, where the sign-in button is, when the server refuses this phone's sign-in.
function SignInLostRedirect() {
  const { signInLost } = useBudget();
  useEffect(() => { if (signInLost) router.navigate('/bank'); }, [signInLost]);
  return null;
}

export default function RootLayout() {
  const scheme = useColorScheme();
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
