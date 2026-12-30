// /train/dizainas: the design preview of style B for TRAIN. The shared base is the same as /dizainas in EAT; here the TRAIN extra colours and
// cards are added. Shows the colours with their contrast, the fonts, the buttons, the notices, the states and the icons, in the phone's
// theme or in the other one. Nothing here is saved.
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ICON_NAMES, Icon } from '@/components/icon';
import { Notice } from '@/components/notice';
import { SegmentedControl } from '@/components/segmented-control';
import { Text } from '@/components/text';
import { lt } from '@/i18n/lt';
import { contrastPairs, pairRatio } from '@/theme/pairs';
import { RADII, SPACE } from '@/theme/shapes';
import { ThemeOverrideContext, useTokens } from '@/theme/theme-override';
import type { ThemeName } from '@/theme/tokens';
import { TYPE, type TypeVariant } from '@/theme/typography';
import { TRAIN_ICONS, TrainIcon, type TrainIconName } from '@/train/components/train-icon';
import { TrainScreenState } from '@/train/components/train-screen-state';
import { trainLt } from '@/train/i18n/lt';
import { trainColors, trainPairRatio, trainPairs, type TrainPair } from '@/train/theme/train-tokens';

const d = trainLt.design;
type ThemeChoice = 'phone' | ThemeName;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text variant="h2" role="heading" aria-level={2}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function PairList({ pairs, testID }: { pairs: { label: string; fg: string; bg: string; min: number }[]; testID: string }) {
  const t = useTokens();
  return (
    <View style={styles.gap} testID={testID}>
      {pairs.map((p) => {
        const ratio = (p as TrainPair).kind ? trainPairRatio(p as TrainPair) : pairRatio(p as never);
        const ok = ratio >= p.min;
        return (
          <View key={p.label} style={styles.pairRow}>
            <View style={[styles.sample, { backgroundColor: p.bg, borderColor: t.color.lineStrong }]}>
              <View style={[styles.dot, { backgroundColor: p.fg }]} />
            </View>
            <Text variant="small" style={styles.flex}>
              {p.label}
            </Text>
            <Text variant="number">{`${ratio.toFixed(1).replace('.', ',')} : 1`}</Text>
            <Icon name={ok ? 'patikrinta' : 'klaida'} size={16} color={ok ? t.state.verified.text : t.state.error.text} />
            <Text variant="smallStrong">{ok ? d.pass : d.fail}</Text>
          </View>
        );
      })}
    </View>
  );
}

function Samples() {
  const t = useTokens();
  const x = trainColors(t);
  const row = (bg: string, border: string) => [styles.sampleCard, { backgroundColor: bg, borderColor: border }];
  return (
    <View style={styles.gap} testID="train-samples">
      <View style={row(x.timer.bg, x.timer.bg)}>
        <TrainIcon name="laikmatis" size={20} color={x.timer.text} />
        <Text variant="bodyStrong" tone="onInk">
          {d.sampleTimer}
        </Text>
      </View>
      <View style={row(x.setDone.bg, x.setDone.text)}>
        <Icon name="patikrinta" size={20} color={x.setDone.text} />
        <Text variant="bodyStrong" style={{ color: x.setDone.text }}>
          {d.sampleSetDone}
        </Text>
      </View>
      <View style={row(x.record.bg, x.record.icon)}>
        <TrainIcon name="rekordas" size={20} color={x.record.icon} />
        <Text variant="bodyStrong">{d.sampleRecord}</Text>
      </View>
      <View style={row(x.cardio.bg, x.cardio.mark)}>
        <TrainIcon name="kardio" size={20} color={x.cardio.mark} />
        <Text variant="bodyStrong" style={{ color: x.cardio.text }}>
          {d.sampleCardio}
        </Text>
      </View>
      <View style={row(x.pain.bg, x.pain.text)}>
        <Icon name="klaida" size={20} color={x.pain.text} />
        <Text variant="bodyStrong" style={{ color: x.pain.text }}>
          {d.samplePain}
        </Text>
      </View>
      <View style={row(x.suggestion.bg, x.suggestion.text)}>
        <Icon name="pasiulymas" size={20} color={x.suggestion.text} />
        <Text variant="bodyStrong" style={{ color: x.suggestion.text }}>
          {d.sampleSuggestion}
        </Text>
      </View>
      <Text variant="small" tone="textMuted">
        {d.muscleLevels}
      </Text>
      <View style={styles.levels} testID="muscle-levels">
        {(['low', 'mid', 'high'] as const).map((k) => (
          <View key={k} style={[styles.level, { backgroundColor: x.muscle[k], borderColor: t.color.text, borderWidth: x.muscle[`${k}Width` as const] }]} />
        ))}
        <View style={[styles.level, { backgroundColor: x.muscle.empty, borderColor: x.muscle.lagging, borderWidth: 2, borderStyle: 'dashed' }]} />
      </View>
    </View>
  );
}

function Page({ choice, onChoice }: { choice: ThemeChoice; onChoice: (c: ThemeChoice) => void }) {
  const t = useTokens();
  const insets = useSafeAreaInsets();
  const variants = Object.keys(TYPE) as TypeVariant[];
  return (
    <ScrollView testID="design-screen" style={[styles.root, { backgroundColor: t.color.bg }]} contentContainerStyle={[styles.content, { paddingTop: insets.top + SPACE.lg }]}>
      <Text variant="h1" role="heading" aria-level={1}>
        {d.title}
      </Text>
      <Text tone="textMuted">{d.intro}</Text>
      <SegmentedControl<ThemeChoice>
        label={d.themeLabel}
        value={choice}
        onChange={onChoice}
        options={[
          { value: 'phone', label: d.themePhone },
          { value: 'light', label: d.themeLight },
          { value: 'dark', label: d.themeDark },
        ]}
      />
      <Section title={d.colors}>
        <PairList pairs={contrastPairs(t)} testID="contrast-list" />
      </Section>
      <Section title={d.trainColors}>
        <PairList pairs={trainPairs(t)} testID="train-contrast-list" />
        <Samples />
      </Section>
      <Section title={d.fonts}>
        {variants.map((v) => (
          <Text key={v} variant={v}>
            {`${v} · ${TYPE[v].size} px`}
          </Text>
        ))}
      </Section>
      <Section title={d.buttons}>
        <Button label={d.sampleBtn} onPress={() => undefined} />
        <Button label={d.sampleBtn} variant="secondary" onPress={() => undefined} />
        <Button label={d.sampleBtn} variant="soft" onPress={() => undefined} />
        <Button label={d.sampleBtn} variant="text" onPress={() => undefined} />
      </Section>
      <Section title={d.notices}>
        <Notice tone="ok">{d.noticeOk}</Notice>
        <Notice tone="unclear">{d.noticeUnclear}</Notice>
        <Notice tone="error">{d.noticeError}</Notice>
        <Notice tone="text">{d.noticeText}</Notice>
      </Section>
      <Section title={d.states}>
        <Card>
          <TrainScreenState kind="loading" />
        </Card>
        <Card>
          <TrainScreenState kind="empty" title={d.emptyTitle} hint={d.emptyHint} />
        </Card>
        <Card>
          <TrainScreenState kind="error" onRetry={() => undefined} info={{ code: '57014', dbMissing: false }} />
        </Card>
        <Card>
          <TrainScreenState kind="offline" onRetry={() => undefined} />
        </Card>
      </Section>
      <Section title={d.icons}>
        <View style={styles.icons}>
          {ICON_NAMES.map((n) => (
            <View key={n} style={styles.iconBox}>
              <Icon name={n} size={22} />
              <Text variant="micro" tone="textMuted" lines={1}>
                {n}
              </Text>
            </View>
          ))}
          {(Object.keys(TRAIN_ICONS) as TrainIconName[]).map((n) => (
            <View key={n} style={styles.iconBox}>
              <TrainIcon name={n} size={22} />
              <Text variant="micro" tone="textMuted" lines={1}>
                {n}
              </Text>
            </View>
          ))}
        </View>
      </Section>
      <Text variant="small" tone="textMuted">
        {lt.status.verified} · {lt.status.estimated} · {lt.status.unclear}
      </Text>
    </ScrollView>
  );
}

export function TrainDesignScreen() {
  const [choice, setChoice] = useState<ThemeChoice>('phone');
  return (
    <ThemeOverrideContext.Provider value={choice === 'phone' ? null : choice}>
      <Page choice={choice} onChoice={setChoice} />
    </ThemeOverrideContext.Provider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: SPACE.lg, gap: SPACE.xl },
  section: { gap: SPACE.md },
  gap: { gap: SPACE.sm },
  flex: { flex: 1, minWidth: 0 },
  pairRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  sample: { width: 32, height: 24, borderWidth: 1, borderRadius: RADII.tag, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 12, height: 12, borderRadius: 6 },
  sampleCard: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, borderWidth: 1.5, borderRadius: RADII.card, padding: SPACE.md, minHeight: 48 },
  levels: { flexDirection: 'row', gap: SPACE.sm },
  level: { flex: 1, height: 40, borderRadius: RADII.tag },
  icons: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  iconBox: { width: 100, alignItems: 'center', gap: SPACE.xs },
});
