import { useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { canShareFile, saveTextFile, type SaveMethod } from '@/platform/file-io';
import { useTheme } from '@/theme/use-theme';
import { readBackup } from '../data/backup-client';
import { setBackupState } from '../data/backup-state';
import { currentUserId } from '../data/hevy-import-client';
import { getSupabase } from '../data/supabase';
import { useWorkoutsOptional } from '../data/workouts';
import { backupFileName, type BackupFile, type CountLine } from '../domain/backup';
import { buildCsv, csvFileName } from '../domain/export-csv';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Card, Muted, SectionTitle } from './ui';

type State =
  | { kind: 'idle' }
  | { kind: 'reading'; text: string }
  | { kind: 'ready'; rows: number; version: string; name: string }
  | { kind: 'mismatch'; lines: CountLine[] }
  | { kind: 'error' };

/** Downloadable copy of all the owner's data. "Ready" is shown only after every table's row count matched the server. */
export function BackupSection() {
  const { colors } = useTheme();
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const [phoneCount, setPhoneCount] = useState<number | null>(null);
  const [phoneFailed, setPhoneFailed] = useState(false);
  const textRef = useRef<string | null>(null);
  const fileRef = useRef<BackupFile | null>(null);
  const sb = getSupabase();
  const ws = useWorkoutsOptional();
  if (!sb) return null;

  async function prepare() {
    if (!sb) return;
    textRef.current = null;
    fileRef.current = null;
    setSaveNote(null);
    setPhoneFailed(false);
    setState({ kind: 'reading', text: '' });
    try {
      const uid = await currentUserId(sb);
      // A phone storage that cannot be read must not stop the copy of the server's data: say so instead
      let phone: unknown[] = [];
      let failed = false;
      try {
        phone = ws?.repo ? await ws.repo.rawAll() : [];
      } catch {
        failed = true;
      }
      setPhoneFailed(failed);
      setPhoneCount(failed ? null : phone.length);
      const res = await readBackup(sb, uid, (t, n) => setState({ kind: 'reading', text: lt.hevy.backupReading(t, n) }), () => new Date(), phone);
      if (!res.ok) return setState({ kind: 'mismatch', lines: res.lines.filter((l) => !l.ok) });
      textRef.current = res.text;
      fileRef.current = res.file;
      const rows = res.lines.reduce((s, l) => s + l.read.total, 0);
      setState({ kind: 'ready', rows, version: res.file.schema_version ?? '?', name: backupFileName(new Date(res.file.created_at)) });
    } catch {
      setState({ kind: 'error' });
    }
  }

  // Straight from the tap: phones refuse sharing and downloads that start after a wait.
  async function save(name: string, method: SaveMethod, kind: 'json' | 'csv' = 'json') {
    if (!textRef.current || !fileRef.current) return;
    const r = kind === 'csv'
      ? await saveTextFile(csvFileName(new Date(fileRef.current.created_at)), buildCsv(fileRef.current), 'text/csv;charset=utf-8', method)
      : await saveTextFile(name, textRef.current, 'application/json', method);
    // Only a copy the phone accepted counts as made; a cancelled or failed save leaves the reminder as it was. The CSV is not a copy (it leaves out deleted rows).
    if (r.status === 'done' && kind === 'json') setBackupState({ lastSavedAt: new Date().toISOString(), snoozedUntil: null });
    setSaveNote(
      r.status === 'done' ? lt.hevy.backupSaved
        : r.status === 'cancelled' ? lt.hevy.backupCancelled
          : r.status === 'unsupported' ? lt.hevy.backupUnsupported
            : lt.hevy.backupSaveFailed,
    );
  }

  const canShare = canShareFile('train-kopija.json', 'application/json');
  return (
    <View style={{ gap: 10 }}>
      <SectionTitle>{lt.hevy.backupTitle}</SectionTitle>
      <Card label={lt.hevy.backupTitle}>
        <Muted>{lt.hevy.backupBody}</Muted>
        {state.kind === 'reading' ? <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{state.text || lt.hevy.reading}</Text> : null}
        {state.kind === 'error' ? <Text accessibilityRole="alert" style={{ color: colors.danger, fontWeight: '600' }}>{'⚠ ' + lt.hevy.backupError}</Text> : null}
        {state.kind === 'mismatch' ? (
          <View accessibilityRole="alert" style={{ gap: 4 }}>
            <Text style={{ color: colors.danger, fontWeight: '700' }}>{lt.hevy.backupMismatch}</Text>
            {state.lines.map((l) => <Muted key={l.table}>{lt.hevy.backupMismatchLine(l.table, l.read.total, l.server.total)}</Muted>)}
          </View>
        ) : null}
        {state.kind === 'ready' ? (
          <View style={{ gap: 8 }}>
            <Text accessibilityLiveRegion="polite" style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>{lt.hevy.backupReady}</Text>
            <Muted>{lt.hevy.backupReadyBody(state.rows, state.version)}</Muted>
            {phoneCount !== null ? <Muted>{lt.work.phoneBackup(phoneCount)}</Muted> : null}
            {phoneFailed ? <Text accessibilityRole="alert" style={{ color: colors.danger, fontWeight: '600' }}>{'⚠ ' + lt.work.phoneBackupFailed}</Text> : null}
            {canShare ? <Btn variant="primary" label={lt.hevy.backupShare} onPress={() => void save(state.name, 'share')} /> : null}
            <Btn variant={canShare ? 'secondary' : 'primary'} label={lt.hevy.backupDownload} onPress={() => void save(state.name, 'download')} />
            <Muted>{lt.hevy.backupShareHint}</Muted>
            <Muted>{lt.hevy.csvBody}</Muted>
            {canShare ? <Btn label={lt.hevy.csvShare} onPress={() => void save(state.name, 'share', 'csv')} /> : null}
            <Btn label={lt.hevy.csvDownload} onPress={() => void save(state.name, 'download', 'csv')} />
            {saveNote ? <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{saveNote}</Text> : null}
          </View>
        ) : null}
        <Btn label={lt.hevy.backupPrepare} disabled={state.kind === 'reading'} onPress={() => void prepare()} />
      </Card>
    </View>
  );
}
