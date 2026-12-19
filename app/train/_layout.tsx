import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { View } from 'react-native';

import { MIN_TOUCH } from '@/theme/layout';
import { useTheme } from '@/theme/use-theme';
import { ImportBanner } from '@/train/components/import-banner';
import { ReloginBanner } from '@/train/components/relogin-banner';
import { AuthGate } from '@/train/components/auth-gate';
import { AuthProvider } from '@/train/data/auth';
import { SketchProvider } from '@/train/data/sketch-store';
import { ActiveWorkoutReporter, UpdateProvider } from '@/train/data/update';
import { UpdateBanner } from '@/train/components/update-banner';
import { trainLt } from '@/train/i18n/lt';
const lt = trainLt;

type IconName = keyof typeof Ionicons.glyphMap;

const tabs: { name: string; title: string; icon: IconName }[] = [
  { name: 'index', title: trainLt.tabs.today, icon: 'today-outline' },
  { name: 'treniruote', title: trainLt.tabs.workout, icon: 'barbell-outline' },
  { name: 'istorija', title: trainLt.tabs.history, icon: 'calendar-outline' },
  { name: 'pazanga', title: trainLt.tabs.progress, icon: 'trending-up-outline' },
  { name: 'nustatymai', title: trainLt.tabs.settings, icon: 'settings-outline' },
];

export default function TrainTabsLayout() {
  const { colors } = useTheme();
  return (
    <UpdateProvider>
      <View style={{ flex: 1 }}>
        <UpdateBanner />
        <AuthProvider>
          <AuthGate>
            <SketchProvider>
              <ActiveWorkoutReporter />
              <View style={{ flex: 1 }}>
                <ReloginBanner />
                <ImportBanner />
                <Tabs
                  screenOptions={{
                    headerShown: false,
                    tabBarActiveTintColor: colors.primary,
                    tabBarInactiveTintColor: colors.textMuted,
                    tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, minHeight: MIN_TOUCH + 20 },
                    tabBarLabelStyle: { fontSize: 10 },
                    tabBarItemStyle: { paddingHorizontal: 0 },
                    tabBarLabelPosition: 'below-icon',
                  }}
                >
                  {tabs.map((t) => (
                    <Tabs.Screen
                      key={t.name}
                      name={t.name}
                      options={{
                        title: t.title,
                        tabBarIcon: ({ color, size }) => <Ionicons name={t.icon} size={size} color={color as string} />,
                      }}
                    />
                  ))}
                  <Tabs.Screen name="importas" options={{ href: null, title: lt.hevy.title }} />
                </Tabs>
              </View>
            </SketchProvider>
          </AuthGate>
        </AuthProvider>
      </View>
    </UpdateProvider>
  );
}
