import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { FontGate } from '@/theme/font-gate';

export default function RootLayout() {
  return (
    <FontGate>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false }} />
    </FontGate>
  );
}
