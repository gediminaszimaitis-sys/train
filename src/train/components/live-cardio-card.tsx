import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { CARDIO_TYPES, formatDuration, isBareMinutes, parseDuration, distanceKmText } from '../domain/cardio';
import { checkCardioCard, type CardioPatch } from '../domain/workout-edit';
import type { StoredCardioCard } from '../domain/workout-record';
import { trainLt as lt } from '../i18n/lt';
import { TextField } from './text-field';
import { Btn, Card, Chip, Muted } from './ui';

type Err = Record<string, string>;

/** What is wrong with the typed numbers, in words (the rules are the cardio form's, C1). */
function errorTexts(card: StoredCardioCard): Err | null {
  const r = checkCardioCard(card);
  if (r.ok) return null;
  const out: Err = {};
  for (const [field, code] of Object.entries(r.errors)) {
    out[field] =
      code === 'max_below_avg' ? lt.cardio.errMaxBelowAvg
      : field === 'duration' ? (code === 'required' ? lt.live.cardioNeedsNumber : lt.cardio.errDuration)
      : field === 'distance' ? lt.cardio.errDistance
      : field === 'rpe' ? lt.cardio.errRpe
      : lt.cardio.errHr;
  }
  return out;
}

/**
 * A cardio card of the workout in progress. The numbers are typed as text and written on the phone as they are typed; "Pažymėti
 * kardio atliktu" reads them with the cardio form's rules and, only then, shows the card as done.
 */
export function LiveCardioCard({ card, savedDone, shownName, onPatch, onTick, onUntick, onRemove }: {
  card: StoredCardioCard;
  /** The phone's own copy says the card is ticked: only then is it shown as done (a tick is drawn after it is written, like a set's). */
  savedDone: boolean;
  shownName: string;
  onPatch: (patch: CardioPatch) => void;
  onTick: () => void;
  onUntick: () => void;
  onRemove: () => void;
}) {
  const { colors } = useTheme();
  // the problems are shown after "mark as done" was pressed, and follow what is typed afterwards
  const [tried, setTried] = useState(false);
  const errors = tried && !card.done ? errorTexts(card) : null;
  const parsed = parseDuration(card.duration);
  const understood = isBareMinutes(card.duration) && parsed.ok && parsed.value !== null ? formatDuration(parsed.value) : null;
  const v = card.values;
  return (
    <Card label={shownName}>
      <Text style={[styles.h, { color: colors.text }]}>{shownName}</Text>
      <Muted>{lt.live.cardioTag}</Muted>
      {card.done && savedDone && v ? (
        <View style={styles.gap}>
          <Text accessibilityLiveRegion="polite" style={[styles.done, { color: colors.text }]}>{lt.live.cardioDone}</Text>
          <Text style={{ color: colors.text }}>
            {[
              v.durationS !== null ? formatDuration(v.durationS) : null,
              v.distanceM !== null ? `${distanceKmText(v.distanceM)} km` : null,
              v.avgHr !== null ? `${lt.cardio.avgHr}: ${v.avgHr}` : null,
              v.maxHr !== null ? `${lt.cardio.maxHr}: ${v.maxHr}` : null,
              v.rpe !== null ? lt.cardio.rpe.split(' ')[0] + ' ' + String(v.rpe).replace('.', ',') : null,
            ].filter(Boolean).join(' · ')}
          </Text>
          <Muted>{lt.live.cardioLocked}</Muted>
          <Btn label={lt.live.cardioEdit} accessibilityLabel={lt.live.cardioEditLabel(shownName)} size={48} onPress={onUntick} />
        </View>
      ) : (
        <View style={styles.gap}>
          <View style={styles.wrap}>
            <Chip label={lt.cardio.typeNone} selected={card.type === null} onPress={() => onPatch({ type: null })} minWidth={88} />
            {CARDIO_TYPES.map((t) => (
              <Chip key={t} label={lt.cardioTypes[t]} selected={card.type === t} onPress={() => onPatch({ type: t })} minWidth={88} />
            ))}
          </View>
          <TextField label={lt.cardio.duration} value={card.duration} onChange={(duration) => onPatch({ duration })} placeholder="26:00" error={errors?.duration} disabled={card.done} />
          {understood ? <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{lt.cardio.durationUnderstood(understood)}</Text> : null}
          <TextField label={lt.cardio.distance} value={card.distanceKm} onChange={(distanceKm) => onPatch({ distanceKm })} numeric placeholder="5,2" error={errors?.distance} disabled={card.done} />
          <TextField label={lt.cardio.avgHr} value={card.avgHr} onChange={(avgHr) => onPatch({ avgHr })} numeric error={errors?.avgHr} disabled={card.done} />
          <TextField label={lt.cardio.maxHr} value={card.maxHr} onChange={(maxHr) => onPatch({ maxHr })} numeric error={errors?.maxHr} disabled={card.done} />
          <TextField label={lt.cardio.rpe} value={card.rpe} onChange={(rpe) => onPatch({ rpe })} numeric error={errors?.rpe} disabled={card.done} />
          <Muted>{lt.cardio.unknownHint}</Muted>
          <Btn
            label={lt.live.cardioTick}
            accessibilityLabel={lt.live.cardioTickLabel(shownName)}
            variant="primary"
            size={48}
            onPress={() => {
              setTried(true);
              onTick();
            }}
          />
          <Btn label={lt.live.cardioRemove} accessibilityLabel={lt.live.cardioRemoveLabel(shownName)} variant="plain" size={48} onPress={onRemove} />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  h: { fontSize: 17, fontWeight: '700' },
  done: { fontSize: 16, fontWeight: '700' },
});
