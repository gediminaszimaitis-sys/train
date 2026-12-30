import { useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { cardName, loadCard } from '../data/exercise-card-client';
import { usePrefs } from '../data/prefs';
import { useCachedResource } from '../data/use-cached-resource';
import { displayNames } from '../domain/exercise-names';
import { chooseSteps, splitMuscles, youtubeUrl, type CardData } from '../domain/exercise-info';
import { trainLt as lt } from '../i18n/lt';
import { TrainScreenState as ScreenState } from '@/train/components/train-screen-state';
import { Btn, Card, Muted, SectionTitle } from './ui';
import { AlternativesList } from './alternatives-list';
import { MuscleFigure } from './muscle-figure';
import { figureFor } from '../domain/muscle-figure';

/** The card of one exercise: names, steps (Lithuanian, with a button for English), muscles, equipment and a YouTube search. */
export function ExerciseCardView({ exerciseId, onClose, onOpenOther, extra }: { exerciseId: string; onClose: () => void; onOpenOther: (id: string) => void; extra?: React.ReactNode }) {
  const res = useCachedResource<CardData>(cardName(exerciseId), (sb) => loadCard(sb, exerciseId));
  return (
    <View style={styles.root}>
      <Btn label={lt.card.close} icon="close" onPress={onClose} style={styles.close} />
      {res.phase === 'loading' ? <ScreenState kind="loading" /> : null}
      {res.phase === 'noConnection' || res.phase === 'error' ? (
        <View style={styles.gap}>
          <Text accessibilityRole="alert" style={styles.warn}>{'⚠ ' + (res.phase === 'noConnection' ? lt.card.noConnection : lt.card.notFound)}</Text>
          <Btn label={lt.card.retry} onPress={res.refresh} />
        </View>
      ) : null}
      {res.data ? <CardBody card={res.data} fromPhone={res.fromPhone || res.refreshFailed} extra={extra} onOpenOther={onOpenOther} /> : null}
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <Text style={{ color: colors.text, fontSize: 16 }}>
      <Text style={{ fontWeight: '700' }}>{label + ': '}</Text>
      {value}
    </Text>
  );
}

function CardBody({ card, fromPhone, extra, onOpenOther }: { card: CardData; fromPhone: boolean; extra?: React.ReactNode; onOpenOther: (id: string) => void }) {
  const { colors } = useTheme();
  const { nameLang } = usePrefs();
  const [english, setEnglish] = useState(false);
  const names = displayNames({ name: card.nameLt, nameEn: card.nameEn }, nameLang);
  const view = chooseSteps(card, english);
  const { main, helping } = splitMuscles(card.muscles);
  const muscleText = (xs: typeof main) => xs.map((m) => lt.muscles[m.muscle as keyof typeof lt.muscles] ?? m.muscle).join(', ');
  const figure = figureFor(card.muscles);
  const muscleName = (code: string) => lt.muscles[code as keyof typeof lt.muscles] ?? code;
  const equip = card.equipment ? lt.card.equipmentNames[card.equipment] ?? card.equipment : null;
  return (
    <View style={styles.gap}>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{names.main}</Text>
      {names.sub ? <Muted>{names.sub}</Muted> : null}
      {fromPhone ? <Muted>{lt.card.fromPhone}</Muted> : null}
      <Card label={lt.card.names}>
        <Row label={lt.card.nameLt} value={card.nameLt} />
        <Row label={lt.card.nameEn} value={card.nameEn ?? '–'} />
        {equip ? <Row label={lt.card.equipment} value={equip} /> : null}
        {card.level ? <Row label={lt.card.level} value={lt.card.levelNames[card.level] ?? card.level} /> : null}
        {card.movement ? <Row label={lt.card.movement} value={lt.card.movementNames[card.movement] ?? card.movement} /> : null}
      </Card>
      <Card label={lt.card.muscles}>
        <SectionTitle>{lt.card.muscles}</SectionTitle>
        {card.muscles.length === 0 ? <Muted>{lt.card.musclesNone}</Muted> : null}
        {main.length > 0 ? <Row label={lt.card.musclesMain} value={muscleText(main)} /> : null}
        {helping.length > 0 ? <Row label={lt.card.musclesHelping} value={muscleText(helping)} /> : null}
        {card.muscles.some((m) => m.needsReview) ? <Muted>{lt.card.figureGuessed + lt.card.musclesAuto}</Muted> : null}
        {card.muscles.length > 0 ? (
          <>
            <MuscleFigure muscles={card.muscles} />
            {main.length > 0 ? <Text style={{ color: colors.text }}>{lt.card.figureLegendMain}</Text> : null}
            {helping.length > 0 ? <Text style={{ color: colors.text }}>{lt.card.figureLegendHelping}</Text> : null}
            {figure.noRegion.length > 0 ? <Text style={{ color: colors.text }}>{lt.card.figureNoRegion(figure.noRegion.map(muscleName).join(', '))}</Text> : null}
            {figure.hasDeltoid ? <Muted>{lt.card.figureDeltoid}</Muted> : null}
          </>
        ) : null}
      </Card>
      <Card label={lt.card.steps}>
        <SectionTitle>{lt.card.steps}</SectionTitle>
        {card.borrowedFrom ? (
          <Text style={{ color: colors.text, fontWeight: '600' }}>{lt.card.stepsBorrowed(displayNames({ name: card.borrowedFrom.nameLt, nameEn: card.borrowedFrom.nameEn }, nameLang).main)}</Text>
        ) : null}
        {view.kind === 'none' ? <Text style={{ color: colors.text, fontWeight: '600' }}>{lt.card.stepsNone}</Text> : null}
        {view.kind === 'steps' ? (
          <>
            {view.onlyEnglish ? <Muted>{lt.card.stepsOnlyEnglish}</Muted> : null}
            {view.machine ? <Muted>{lt.card.stepsMachine}</Muted> : null}
            {view.steps.map((s, i) => (
              <Text key={i} style={{ color: colors.text, fontSize: 16 }}>{`${i + 1}. ${s}`}</Text>
            ))}
            {view.other ? (
              <Btn label={view.other === 'en' ? lt.card.english : lt.card.lithuanian} onPress={() => setEnglish(view.other === 'en')} />
            ) : null}
          </>
        ) : null}
      </Card>
      <Btn label={lt.card.youtube} icon="logo-youtube" onPress={() => void Linking.openURL(youtubeUrl(card))} />
      <Muted>{lt.card.youtubeHint}</Muted>
      <AlternativesList exerciseId={card.id} onPick={(e) => onOpenOther(e.id)} actionLabel={lt.alt.openLabel} />
      {extra}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  gap: { gap: 10 },
  close: { alignSelf: 'flex-start' },
  title: { fontSize: 22, fontWeight: '700' },
  warn: { fontSize: 16, fontWeight: '700' },
});
