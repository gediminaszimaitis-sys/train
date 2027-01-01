import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Linking, StyleSheet, View } from 'react-native';

import { cardName, loadCard } from '../data/exercise-card-client';
import { usePrefs } from '../data/prefs';
import { useCachedResource } from '../data/use-cached-resource';
import { displayNames } from '../domain/exercise-names';
import { chooseSteps, splitMuscles, youtubeUrl, type CardData } from '../domain/exercise-info';
import { trainLt as lt } from '../i18n/lt';
import { TrainScreenState as ScreenState } from '@/train/components/train-screen-state';
import { Btn, Card, Muted, SectionTitle } from './ui';
import { AlternativesList } from './alternatives-list';
import { ExerciseMedia } from './exercise-media';
import { CardioHistory, CardioOverview } from './exercise-cardio';
import { ExerciseHistory } from './exercise-history';
import { ExerciseOverviewStats } from './exercise-overview';
import { figureFor } from '../domain/muscle-figure';
import { Text } from '@/components/text';
import { Notice } from '@/components/notice';
import { SegmentedControl } from '@/components/segmented-control';

type Tab = 'overview' | 'history' | 'how';

/**
 * The card of one exercise, in tabs: Apžvalga (the place for the picture or video, muscles, chart, records), Istorija (every workout with it) and Kaip atlikti (names, steps
 * with a button for English, equipment, a YouTube search, similar exercises). The tab is kept while the card is open.
 */
export function ExerciseCardView({ exerciseId, onClose, onOpenOther, extra }: { exerciseId: string; onClose: () => void; onOpenOther: (id: string) => void; extra?: React.ReactNode }) {
  const res = useCachedResource<CardData>(cardName(exerciseId), (sb) => loadCard(sb, exerciseId));
  return (
    <View style={styles.root}>
      <Btn label={lt.card.close} icon="uzdaryti" onPress={onClose} style={styles.close} />
      {res.phase === 'loading' ? <ScreenState kind="loading" /> : null}
      {res.phase === 'noConnection' || res.phase === 'error' ? (
        <View style={styles.gap}>
          <Notice tone="unclear" variant="bodyStrong" role="alert">{res.phase === 'noConnection' ? lt.card.noConnection : lt.card.notFound}</Notice>
          <Btn label={lt.card.retry} onPress={res.refresh} />
        </View>
      ) : null}
      {res.data ? <CardBody card={res.data} fromPhone={res.fromPhone || res.refreshFailed} extra={extra} onOpenOther={onOpenOther} onClose={onClose} /> : null}
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <Text>
      <Text variant="bodyStrong">{label + ': '}</Text>
      {value}
    </Text>
  );
}

function CardBody({ card, fromPhone, extra, onOpenOther, onClose }: { card: CardData; fromPhone: boolean; extra?: React.ReactNode; onOpenOther: (id: string) => void; onClose: () => void }) {
  const router = useRouter();
  // the card is a window on top of the screen: it closes, then the history opens that workout (or cardio record)
  const openInHistory = (id: string) => {
    onClose();
    router.navigate({ pathname: '/train/istorija', params: { open: id } });
  };
  const { nameLang } = usePrefs();
  const [english, setEnglish] = useState(false);
  const [tab, setTab] = useState<Tab>('overview');
  const names = displayNames({ name: card.nameLt, nameEn: card.nameEn }, nameLang);
  const view = chooseSteps(card, english);
  const { main, helping } = splitMuscles(card.muscles);
  const muscleText = (xs: typeof main) => xs.map((m) => lt.muscles[m.muscle as keyof typeof lt.muscles] ?? m.muscle).join(', ');
  const figure = figureFor(card.muscles);
  const muscleName = (code: string) => lt.muscles[code as keyof typeof lt.muscles] ?? code;
  const equip = card.equipment ? lt.card.equipmentNames[card.equipment] ?? card.equipment : null;
  const isCardio = card.movement === 'cardio' || card.category === 'cardio';
  return (
    <View style={styles.gap}>
      <Text variant="h2" accessibilityRole="header">{names.main}</Text>
      {names.sub ? <Muted>{names.sub}</Muted> : null}
      {fromPhone ? <Muted>{lt.card.fromPhone}</Muted> : null}
      <SegmentedControl<Tab>
        label={lt.card.tabsLabel}
        value={tab}
        onChange={setTab}
        options={[{ value: 'overview', label: lt.card.tabOverview }, { value: 'history', label: lt.card.tabHistory }, { value: 'how', label: lt.card.tabHow }]}
      />
      {tab === 'overview' ? (
        <View style={styles.gap} accessibilityLabel={lt.card.tabOverview}>
          <ExerciseMedia exerciseId={card.id} name={names.main} muscles={card.muscles} />
          {isCardio && card.muscles.length === 0 ? null : <Card label={lt.card.muscles}>
            <SectionTitle>{lt.card.muscles}</SectionTitle>
            {card.muscles.length === 0 ? <Muted>{lt.card.musclesNone}</Muted> : null}
            {main.length > 0 ? <Row label={lt.card.musclesMain} value={muscleText(main)} /> : null}
            {helping.length > 0 ? <Row label={lt.card.musclesHelping} value={muscleText(helping)} /> : null}
            {card.muscles.some((m) => m.needsReview) ? <Notice tone="unclear" variant="small">{lt.card.figureGuessed + lt.card.musclesAuto}</Notice> : null}
            {card.muscles.length > 0 ? (
              <>
                {main.length > 0 ? <Text>{lt.card.figureLegendMain}</Text> : null}
                {helping.length > 0 ? <Text>{lt.card.figureLegendHelping}</Text> : null}
                {figure.noRegion.length > 0 ? <Text>{lt.card.figureNoRegion(figure.noRegion.map(muscleName).join(', '))}</Text> : null}
                {figure.hasDeltoid ? <Muted>{lt.card.figureDeltoid}</Muted> : null}
              </>
            ) : null}
          </Card>}
          {isCardio ? <CardioOverview exerciseId={card.id} /> : <ExerciseOverviewStats exerciseId={card.id} equipment={card.equipment} name={names.main} />}
        </View>
      ) : tab === 'history' ? (
        <View style={styles.gap} accessibilityLabel={lt.card.tabHistory}>
          {isCardio ? <CardioHistory exerciseId={card.id} onOpenCardio={openInHistory} /> : <ExerciseHistory exerciseId={card.id} onOpenWorkout={openInHistory} />}
        </View>
      ) : (
        <View style={styles.gap} accessibilityLabel={lt.card.tabHow}>
          <Card label={lt.card.names}>
            <Row label={lt.card.nameLt} value={card.nameLt} />
            <Row label={lt.card.nameEn} value={card.nameEn ?? '–'} />
            {equip ? <Row label={lt.card.equipment} value={equip} /> : null}
            {card.level ? <Row label={lt.card.level} value={lt.card.levelNames[card.level] ?? card.level} /> : null}
            {card.movement ? <Row label={lt.card.movement} value={lt.card.movementNames[card.movement] ?? card.movement} /> : null}
          </Card>
          <Card label={lt.card.steps}>
            <SectionTitle>{lt.card.steps}</SectionTitle>
            {card.borrowedFrom ? (
              <Text variant="bodyStrong">{lt.card.stepsBorrowed(displayNames({ name: card.borrowedFrom.nameLt, nameEn: card.borrowedFrom.nameEn }, nameLang).main)}</Text>
            ) : null}
            {view.kind === 'none' ? <Text variant="bodyStrong">{lt.card.stepsNone}</Text> : null}
            {view.kind === 'steps' ? (
              <>
                {view.onlyEnglish ? <Muted>{lt.card.stepsOnlyEnglish}</Muted> : null}
                {view.machine ? <Muted>{lt.card.stepsMachine}</Muted> : null}
                {view.steps.map((s, i) => (
                  <Text key={i}>{`${i + 1}. ${s}`}</Text>
                ))}
                {view.other ? (
                  <Btn label={view.other === 'en' ? lt.card.english : lt.card.lithuanian} onPress={() => setEnglish(view.other === 'en')} />
                ) : null}
              </>
            ) : null}
          </Card>
          <Btn label={lt.card.youtube} icon="isore" onPress={() => void Linking.openURL(youtubeUrl(card))} />
          <Muted>{lt.card.youtubeHint}</Muted>
          <AlternativesList exerciseId={card.id} onPick={(e) => onOpenOther(e.id)} actionLabel={lt.alt.openLabel} />
        </View>
      )}
      {extra}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  gap: { gap: 10 },
  close: { alignSelf: 'flex-start' },
});
