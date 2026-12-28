import { View } from 'react-native';

import { setPrefs, usePrefs } from '../data/prefs';
import { trainLt as lt } from '../i18n/lt';
import { Card, Chip, Muted, SectionTitle } from './ui';

/** Screen wake lock and rest sound: each can be turned off; kept on this phone only. */
export function DeviceSettings() {
  const p = usePrefs();
  return (
    <View style={{ gap: 10 }}>
      <SectionTitle>{lt.settings.deviceTitle}</SectionTitle>
      <Card label={lt.settings.awakeLabel}>
        <Muted>{lt.settings.awakeLabel}</Muted>
        <Chip label={p.keepAwake ? lt.settings.soundOn : lt.settings.soundOff} accessibilityLabel={`${lt.settings.awakeLabel}: ${p.keepAwake ? lt.settings.soundOn : lt.settings.soundOff}`} selected={p.keepAwake} onPress={() => setPrefs({ keepAwake: !p.keepAwake })} minWidth={120} />
        <Muted>{lt.settings.awakeHint}</Muted>
      </Card>
      <Card label={lt.settings.soundLabel}>
        <Muted>{lt.settings.soundLabel}</Muted>
        <Chip label={p.sound ? lt.settings.soundOn : lt.settings.soundOff} accessibilityLabel={`${lt.settings.soundLabel}: ${p.sound ? lt.settings.soundOn : lt.settings.soundOff}`} selected={p.sound} onPress={() => setPrefs({ sound: !p.sound })} minWidth={120} />
        <Muted>{lt.settings.soundBody}</Muted>
      </Card>
      <Card label={lt.settings.nameLangTitle}>
        <Muted>{lt.settings.nameLangTitle}</Muted>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <Chip label={lt.settings.nameLangEn} selected={p.nameLang === 'en'} onPress={() => setPrefs({ nameLang: 'en' })} minWidth={120} />
          <Chip label={lt.settings.nameLangLt} selected={p.nameLang === 'lt'} onPress={() => setPrefs({ nameLang: 'lt' })} minWidth={120} />
        </View>
        <Muted>{lt.settings.nameLangBody}</Muted>
      </Card>
      <Card label={lt.settings.creditsTitle}>
        <Muted>{lt.settings.creditsTitle}</Muted>
        <Muted>{lt.settings.creditsBody}</Muted>
      </Card>
    </View>
  );
}
