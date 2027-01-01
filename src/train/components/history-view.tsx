import { UnsentWorkouts } from './unsent-workouts';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Screen } from '@/components/screen';
import { TrainScreenState as ScreenState } from '@/train/components/train-screen-state';
import { MIN_TOUCH } from '@/theme/layout';
import { useTokens } from '@/theme/theme-override';
import {
  calendarWeeks, dateOf, dayCounts, formatVilniusDateTime, latestMonth, monthsWithRows, rowsOfDay, rowsOfMonth, searchRows, yearsWithRows,
  type HistoryRow, type NameIndex,
} from '../domain/history';
import { formatDecimal } from '../domain/numbers';
import { useHistory } from '../data/use-history';
import { trainLt as lt } from '../i18n/lt';
import { useLocalizedNames } from '../data/use-localized-names';
import { ReadError } from './read-error';
import { HistoryDetail } from './history-detail';
import { HistoryPending } from './deleted-view';
import { Btn, Chip, Muted, SectionTitle, useInputType } from './ui';
import { Notice } from '@/components/notice';
import { Text } from '@/components/text';

const PAGE = 40;

function rowTexts(r: HistoryRow, names: NameIndex): { title: string; sub: string } {
  const first = names.get(r.exercise_ids[0] ?? '')?.name;
  if (r.kind === 'cardio') {
    return {
      title: lt.hist.cardioTitle(first ?? lt.hist.unknownExercise),
      sub: lt.hist.cardioSub(r.duration_s === null ? null : Math.round(r.duration_s / 60), r.distance_m === null ? null : formatDecimal(r.distance_m / 1000)),
    };
  }
  return {
    title: r.name ?? first ?? lt.hist.workoutFallback,
    sub: lt.hist.rowSub(r.exercise_count, r.working_sets, r.duration_s === null ? null : Math.round(r.duration_s / 60)) + (r.has_pain ? ` · ${lt.hist.pain}` : ''),
  };
}

function Rows({ rows, names, onOpen }: { rows: HistoryRow[]; names: NameIndex; onOpen: (r: HistoryRow) => void }) {
  const [shown, setShown] = useState(PAGE);
  const slice = rows.slice(0, shown);
  return (
    <View style={styles.gap}>
      {slice.map((r) => {
        const t = rowTexts(r, names);
        return (
          <Btn
            key={r.id}
            label={`${r.local_date} · ${t.title}\n${t.sub}`}
            accessibilityLabel={`${lt.history.open}: ${r.local_date} ${t.title}`}
            size={56}
            onPress={() => onOpen(r)}
          />
        );
      })}
      {rows.length > shown ? <Btn label={lt.hist.showMore(Math.min(PAGE, rows.length - shown))} onPress={() => setShown(shown + PAGE)} /> : null}
    </View>
  );
}

function Calendar({ rows, year, month, day, onDay }: { rows: HistoryRow[]; year: number; month: number; day: number | null; onDay: (d: number | null) => void }) {
  const tok = useTokens();
  const counts = dayCounts(rows, year, month);
  return (
    <View style={styles.gap} accessibilityLabel={lt.hist.monthOf(year, lt.hist.monthsLong[month - 1])}>
      <View style={styles.week}>
        {lt.hist.weekdays.map((w) => (
          <Text variant="smallStrong" tone="textMuted" key={w} style={styles.weekday}>{w}</Text>
        ))}
      </View>
      {calendarWeeks(year, month).map((week, i) => (
        <View key={i} style={styles.week}>
          {week.map((d, j) => {
            if (d === null) return <View key={j} style={styles.cell} />;
            const n = counts[d] ?? 0;
            const date = dateOf(year, month, d);
            if (n === 0) {
              return (
                <View key={j} style={styles.cell} accessibilityLabel={lt.hist.dayNone(date)}>
                  <Text variant="small" tone="textMuted">{d}</Text>
                </View>
              );
            }
            const picked = day === d;
            return (
              <Pressable
                key={j}
                accessibilityRole="button"
                accessibilityLabel={lt.hist.dayWith(date, n)}
                accessibilityState={{ selected: picked }}
                onPress={() => onDay(picked ? null : d)}
                style={[styles.cell, styles.cellOn, { borderColor: picked ? tok.color.primary : tok.color.lineStrong, backgroundColor: picked ? tok.color.primary : tok.color.surface }]}
              >
                <Text variant="smallStrong" style={[{ color: picked ? tok.color.onPrimary : tok.color.text }]}>{d}</Text>
                <Text variant="micro" style={[{ color: picked ? tok.color.onPrimary : tok.color.text }]}>{`● ${n}`}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** The real history (when the app is connected to a database). */
export function HistoryView() {
  const tok = useTokens();
  const inputType = useInputType('body');
  const h = useHistory();
  const router = useRouter();
  const shownNames = useLocalizedNames(h.names);
  const [picked, setOpen] = useState<HistoryRow | null>(null);
  // the exercise card sends here with ?open=<id>: that workout or cardio record opens as soon as the list has it
  const { open: wanted } = useLocalSearchParams<{ open?: string }>();
  const wantedRow = wanted ? h.rows.find((x) => x.id === wanted) ?? null : null;
  const open = picked ?? wantedRow;
  const [mode, setMode] = useState<'list' | 'calendar'>('list');
  const [yearPick, setYearPick] = useState<number | null>(null);
  const [monthPick, setMonthPick] = useState<number | null>(null);
  const [day, setDay] = useState<number | null>(null);
  const [query, setQuery] = useState('');

  const years = useMemo(() => yearsWithRows(h.rows), [h.rows]);
  const year = yearPick !== null && years.includes(yearPick) ? yearPick : (years[0] ?? null);
  const months = useMemo(() => (year === null ? [] : monthsWithRows(h.rows, year)), [h.rows, year]);
  const month = monthPick !== null && months.some((m) => m.month === monthPick) ? monthPick : year === null ? null : latestMonth(h.rows, year);
  const searching = query.trim() !== '';
  const found = useMemo(() => (searching ? searchRows(h.rows, query, h.names) : []), [searching, h.rows, h.names, query]);
  const monthRows = useMemo(() => (year === null || month === null ? [] : rowsOfMonth(h.rows, year, month)), [h.rows, year, month]);
  const shownRows = day !== null && year !== null && month !== null ? rowsOfDay(monthRows, dateOf(year, month, day)) : monthRows;

  if (open) {
    return (
      <Screen title={lt.screens.history.title}>
        <HistoryDetail row={open} names={shownNames} onBack={() => {
          setOpen(null);
          if (wanted) router.setParams({ open: '' });
        }} />
      </Screen>
    );
  }
  if (h.phase === 'loading') {
    return (
      <Screen title={lt.screens.history.title}>
        <ScreenState kind="loading" />
      </Screen>
    );
  }
  if (h.phase === 'noConnection' || h.phase === 'error') {
    return (
      <Screen title={lt.screens.history.title}>
        {h.phase === 'error' ? (
          <ReadError onRetry={h.refresh} info={h.errorInfo ?? undefined} />
        ) : (
          <ScreenState kind="offline" hint={lt.hist.noConnHint} onRetry={h.refresh} />
        )}
      </Screen>
    );
  }
  if (h.rows.length === 0) {
    return (
      <Screen title={lt.screens.history.title}>
        <ScreenState kind="empty" title={lt.hist.emptyTitle} hint={lt.hist.emptyHint} />
        <Btn label={lt.hist.refresh} onPress={h.refresh} />
        <Btn label={lt.cardio.add} icon="irasyti" size={MIN_TOUCH} onPress={() => router.navigate('/train/kardio')} />
        <Btn label={lt.del.open} icon="istrinti" size={MIN_TOUCH} onPress={() => router.navigate('/train/istrintos')} />
      </Screen>
    );
  }

  const stale = h.fromPhone || h.refreshFailed;
  const when = h.savedAt ? formatVilniusDateTime(h.savedAt) : '';
  const status = h.refreshing && !h.fromPhone ? lt.hist.refreshing : lt.hist.fresh(when);

  return (
    <Screen title={lt.screens.history.title}>
      <View style={styles.gap}>
        <UnsentWorkouts />
        <HistoryPending scope="cardio" />
        <Btn label={lt.cardio.add} icon="irasyti" size={MIN_TOUCH} onPress={() => router.navigate('/train/kardio')} style={styles.back} />
        <Btn label={lt.del.open} icon="istrinti" size={MIN_TOUCH} onPress={() => router.navigate('/train/istrintos')} style={styles.back} />
        {stale && !(h.refreshing && !h.fromPhone) ? <Notice tone="unclear" variant="small">{lt.hist.fromPhone(when)}</Notice> : <Muted>{status}</Muted>}
        {h.refreshing && stale ? <Muted>{lt.hist.refreshing}</Muted> : null}
        {h.saveFailed ? <Notice tone="unclear" variant="small">{lt.hist.saveFailed}</Notice> : null}
        {h.refreshFailed ? <Notice tone="unclear" variant="small">{lt.hist.refreshFailed}</Notice> : null}
        {!h.refreshing ? <Btn label={stale ? lt.hist.retry : lt.hist.refresh} size={MIN_TOUCH} onPress={h.refresh} style={styles.back} /> : null}
        <TextInput
          accessibilityLabel={lt.hist.searchLabel}
          placeholder={lt.hist.searchPlaceholder}
          placeholderTextColor={tok.color.textMuted}
          value={query}
          onChangeText={(t) => {
            setQuery(t);
            setDay(null);
          }}
          autoCapitalize="none"
          autoCorrect={false}
          style={[styles.input, inputType, { color: tok.color.text, borderColor: tok.color.lineStrong, backgroundColor: tok.color.surface }]}
        />
        {searching ? <Btn label={lt.hist.searchClear} size={MIN_TOUCH} onPress={() => setQuery('')} style={styles.back} /> : null}
      </View>

      {searching ? (
        <View style={styles.gap}>
          <SectionTitle>{found.length === 0 ? lt.hist.searchNone : lt.hist.searchCount(found.length)}</SectionTitle>
          <Rows key={query} rows={found} names={shownNames} onOpen={setOpen} />
        </View>
      ) : (
        <>
          <View style={styles.chips}>
            <Chip label={lt.hist.list} selected={mode === 'list'} onPress={() => setMode('list')} minWidth={96} />
            <Chip label={lt.hist.calendar} selected={mode === 'calendar'} onPress={() => setMode('calendar')} minWidth={96} />
          </View>
          <Muted>{lt.hist.year}</Muted>
          <View style={styles.chips}>
            {years.map((y) => (
              <Chip
                key={y}
                label={String(y)}
                selected={y === year}
                minWidth={64}
                onPress={() => {
                  setYearPick(y);
                  setMonthPick(null);
                  setDay(null);
                }}
              />
            ))}
          </View>
          <Muted>{lt.hist.month}</Muted>
          <View style={styles.chips}>
            {months.map((m) => (
              <Chip
                key={m.month}
                label={lt.hist.monthsShort[m.month - 1]}
                accessibilityLabel={`${lt.hist.monthsLong[m.month - 1]} (${m.count})`}
                selected={m.month === month}
                onPress={() => {
                  setMonthPick(m.month);
                  setDay(null);
                }}
              />
            ))}
          </View>
          {mode === 'calendar' && year !== null && month !== null ? <Calendar rows={h.rows} year={year} month={month} day={day} onDay={setDay} /> : null}
          {day !== null && year !== null && month !== null ? (
            <View style={styles.gap}>
              <SectionTitle>{lt.hist.dayOnly(dateOf(year, month, day))}</SectionTitle>
              <Btn label={lt.hist.dayClear} size={MIN_TOUCH} onPress={() => setDay(null)} style={styles.back} />
            </View>
          ) : null}
          {shownRows.length === 0 ? (
            <Muted>{lt.hist.monthNone}</Muted>
          ) : (
            <Rows key={`${year}-${month}-${day}`} rows={shownRows} names={shownNames} onOpen={setOpen} />
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 12 },
  back: { alignSelf: 'flex-start' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12 },
  week: { flexDirection: 'row', gap: 4 },
  weekday: { flex: 1, textAlign: 'center' },
  cell: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  cellOn: { borderWidth: 1 },
});
