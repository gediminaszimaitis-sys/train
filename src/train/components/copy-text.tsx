import { useState } from 'react';
import { Text, View } from 'react-native';

import { copyText } from '@/platform/clipboard';
import { useTheme } from '@/theme/use-theme';
import { trainLt as lt } from '../i18n/lt';
import { Btn } from './ui';

/** One button that copies the workout text. Where copying does not work, the text is shown to select by hand. */
export function CopyWorkoutText({ text }: { text: string }) {
  const { colors } = useTheme();
  const [state, setState] = useState<'none' | 'ok' | 'failed'>('none');
  return (
    <View style={{ gap: 6 }}>
      <Btn
        label={lt.workoutText.copy}
        icon="copy-outline"
        onPress={() => void copyText(text).then((ok) => setState(ok ? 'ok' : 'failed'))}
      />
      {state === 'ok' ? <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{'✓ ' + lt.workoutText.copied}</Text> : null}
      {state === 'failed' ? (
        <View style={{ gap: 6 }}>
          <Text accessibilityRole="alert" style={{ color: colors.danger, fontWeight: '700' }}>{'⚠ ' + lt.workoutText.copyFailed}</Text>
          <Text selectable accessibilityLabel={lt.workoutText.textLabel} style={{ color: colors.text, fontSize: 13 }}>{text}</Text>
        </View>
      ) : null}
    </View>
  );
}
