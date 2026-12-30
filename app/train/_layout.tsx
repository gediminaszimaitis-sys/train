import { ChangeQueueProvider } from '@/train/data/change-queue';
import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { View } from 'react-native';

import { MIN_TOUCH } from '@/theme/layout';
import { useTheme } from '@/theme/use-theme';
import { ImportBanner } from '@/train/components/import-banner';
import { ReloginBanner } from '@/train/components/relogin-banner';
import { AuthGate } from '@/train/components/auth-gate';
import { LeaveWarning } from '@/train/components/leave-warning';
import { AuthProvider } from '@/train/data/auth';
import { UnsavedProvider, useUnsaved } from '@/train/data/unsaved';
import { WorkoutsProvider } from '@/train/data/workouts';
import { LiveWorkoutProvider } from '@/train/data/live-workout';
import { RestTimerProvider } from '@/train/data/rest-timer';
import { ActiveWorkoutReporter, UpdateProvider } from '@/train/data/update';
import { ExerciseCardHost } from '@/train/components/exercise-card-host';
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

function TrainTabs() {
  const { colors } = useTheme();
  const guard = useUnsaved();
  return (
    <>
      <LeaveWarning />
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
            listeners={({ navigation, route }) => ({
              tabPress: (e) => {
                // Unsaved changes in a routine or in exercise settings: ask before the screen is left.
                if (guard.isDirty()) {
                  e.preventDefault();
                  guard.leave(() => navigation.navigate(route.name));
                }
              },
            })}
            options={{
              title: t.title,
              tabBarIcon: ({ color, size }) => <Ionicons name={t.icon} size={size} color={color as string} />,
            }}
          />
        ))}
        <Tabs.Screen name="importas" options={{ href: null, title: lt.hevy.title }} />
        <Tabs.Screen name="rutinos" options={{ href: null, title: lt.rout.title }} />
        <Tabs.Screen name="istrintos" options={{ href: null, title: lt.del.title }} />
        <Tabs.Screen name="kardio" options={{ href: null, title: lt.cardio.titleNew }} />
        <Tabs.Screen name="taisyti" options={{ href: null, title: lt.edit.title }} />
        <Tabs.Screen name="pratimai" options={{ href: null, title: lt.exset.title }} />
        <Tabs.Screen name="dizainas" options={{ href: null, title: lt.design.title }} />
        <Tabs.Screen name="saugyklos-bandymas" options={{ href: null, title: lt.harness.title }} />
      </Tabs>
    </>
  );
}

export default function TrainTabsLayout() {
  return (
    <UpdateProvider>
      <View style={{ flex: 1 }}>
        <UpdateBanner />
        <AuthProvider>
          <AuthGate>
              <WorkoutsProvider>
                <ChangeQueueProvider>
                <LiveWorkoutProvider>
                  <RestTimerProvider>
                  <UnsavedProvider>
                    <ActiveWorkoutReporter />
                    <View style={{ flex: 1 }}>
                      <ReloginBanner />
                      <ImportBanner />
                      <ExerciseCardHost>
                        <TrainTabs />
                      </ExerciseCardHost>
                    </View>
                  </UnsavedProvider>
                  </RestTimerProvider>
                </LiveWorkoutProvider>
                </ChangeQueueProvider>
              </WorkoutsProvider>
          </AuthGate>
        </AuthProvider>
      </View>
    </UpdateProvider>
  );
}
