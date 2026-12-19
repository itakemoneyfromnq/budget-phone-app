import { SymbolView, SymbolViewProps } from 'expo-symbols';
import { Tabs } from 'expo-router';
import { ColorValue } from 'react-native';
import { useTheme } from '@/lib/theme';

type Icon = SymbolViewProps['name'];
const icon = (name: Icon) => ({ color }: { color: ColorValue }) => <SymbolView name={name} tintColor={color as string} size={26} />;

export default function TabLayout() {
  const t = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.green,
        tabBarInactiveTintColor: t.soft,
        tabBarStyle: { backgroundColor: t.bg, borderTopColor: t.line },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Budget', tabBarIcon: icon({ ios: 'house.fill', android: 'home', web: 'home' }) }} />
      <Tabs.Screen name="activity" options={{ title: 'Activity', tabBarIcon: icon({ ios: 'list.bullet.rectangle', android: 'receipt_long', web: 'receipt_long' }) }} />
      <Tabs.Screen name="goals" options={{ title: 'Goals', tabBarIcon: icon({ ios: 'banknote.fill', android: 'savings', web: 'savings' }) }} />
      <Tabs.Screen name="stats" options={{ title: 'Stats', tabBarIcon: icon({ ios: 'chart.bar.fill', android: 'bar_chart', web: 'bar_chart' }) }} />
      <Tabs.Screen name="bank" options={{ title: 'Bank', tabBarIcon: icon({ ios: 'building.columns.fill', android: 'account_balance', web: 'account_balance' }) }} />
    </Tabs>
  );
}
