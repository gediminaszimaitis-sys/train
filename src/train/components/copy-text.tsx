import { useState } from 'react';
import { View } from 'react-native';

import { copyText } from '@/platform/clipboard';
import { trainLt as lt } from '../i18n/lt';
import { Btn } from './ui';
import { Text } from '@/components/text';
import { Notice } from '@/components/notice';

/** One button that copies the workout text. Where copying does not work, the text is shown to select by hand. */
export function CopyWorkoutText({ text }: { text: string }) {
  const [state, setState] = useState<'none' | 'ok' | 'failed'>('none');
  return (
    <View style={{ gap: 6 }}>
      <Btn
        label={lt.workoutText.copy}
        icon="kopijuoti"
        onPress={() => void copyText(text).then((ok) => setState(ok ? 'ok' : 'failed'))}
      />
      {state === 'ok' ? <Notice tone="ok" role="status">{lt.workoutText.copied}</Notice> : null}
      {state === 'failed' ? (
        <View style={{ gap: 6 }}>
          <Notice tone="error" variant="bodyStrong" role="alert">{lt.workoutText.copyFailed}</Notice>
          <Text variant="small" selectable accessibilityLabel={lt.workoutText.textLabel}>{text}</Text>
        </View>
      ) : null}
    </View>
  );
}
