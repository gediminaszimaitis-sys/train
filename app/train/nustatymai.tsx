import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { Screen } from '@/components/screen';
import { AccountSection } from '@/train/components/account-section';
import { BackupSection } from '@/train/components/backup-section';
import { CapabilityTest } from '@/train/components/capability-test';
import { DeviceSettings } from '@/train/components/device-settings';
import { NotConnected } from '@/train/components/not-connected';
import { Btn, Card, Muted, SectionTitle } from '@/train/components/ui';
import { getSupabase } from '@/train/data/supabase';
import { trainLt as lt } from '@/train/i18n/lt';

export default function SettingsScreen() {
  const router = useRouter();
  const connected = getSupabase() !== null;
  return (
    <Screen title={lt.screens.settings.title}>
      {connected ? (
        <View style={{ gap: 10 }}>
          <SectionTitle>{lt.exset.title}</SectionTitle>
          <Btn label={lt.exset.open} icon="options-outline" onPress={() => router.navigate('/train/pratimai')} />
          <SectionTitle>{lt.rout.title}</SectionTitle>
          <Btn label={lt.rout.open} icon="list" onPress={() => router.navigate('/train/rutinos')} />
        </View>
      ) : (
        <NotConnected />
      )}

      <DeviceSettings />

      {connected ? (
        <View style={{ gap: 10 }}>
          <SectionTitle>{lt.hevy.title}</SectionTitle>
          <Card label={lt.hevy.title}>
            <Muted>{lt.hevy.settingsIntro}</Muted>
            <Btn variant="primary" label={lt.hevy.open} onPress={() => router.push('/train/importas')} />
          </Card>
          <BackupSection />
        </View>
      ) : null}

      <AccountSection />

      <CapabilityTest />
    </Screen>
  );
}
