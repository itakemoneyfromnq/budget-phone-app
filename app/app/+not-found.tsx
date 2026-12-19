import { Link, Stack } from 'expo-router';
import { Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';

export default function NotFoundScreen() {
  const t = useTheme();
  return (
    <>
      <Stack.Screen options={{ title: 'Not found' }} />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, backgroundColor: t.bg }}>
        <Text style={{ fontSize: 20, fontWeight: '800', color: t.ink }}>This screen doesn't exist.</Text>
        <Link href="/" style={{ marginTop: 15, paddingVertical: 15 }}>
          <Text style={{ fontSize: 15, color: t.green }}>Go to your budget</Text>
        </Link>
      </View>
    </>
  );
}
