import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import {
  acquireWakeLock,
  CHECK_IDS,
  copyText,
  loadStored,
  onVisibility,
  runCheck,
  saveStored,
  scheduleBeep,
  type CheckId,
} from "@/platform/capabilities";
import { checkForUpdate, getRunningVersion } from "@/platform/pwa";
import { useTheme } from "@/theme/use-theme";
import {
  buildReport,
  OWNER_QUESTION_IDS,
  parseStored,
  setAnswer,
  type Answer,
  type CheckResult,
  type StoredResults,
} from "../domain/capability-report";
import { WAKE_TEST_S, wakeTestAt, wakeTestLost, type WakeTestState } from '../domain/wake-test';
import { formatClock, remainingSeconds } from "../domain/rest-timer";
import { trainLt as lt } from "../i18n/lt";
import { useNow } from "./use-now";
import { Btn, Card, Chip, Muted, SectionTitle } from "./ui";

const t = lt.phoneTest;
const TIMER_S = 30;

const reportLabels = {
  title: t.reportTitle,
  ios: t.ios,
  notEntered: t.notEntered,
  programSection: t.programSection,
  ownerSection: t.ownerSection,
  checkNames: t.checks as Record<string, string>,
  statuses: t.statuses,
  questionNames: t.questions,
  answers: { yes: t.yes, no: t.no, none: t.answerNone },
  notChecked: t.notChecked,
  version: t.versionLabel,
};

/** Separates what the program can see (top) from what only the owner can confirm on the real phone (bottom). */
export function CapabilityTest() {
  const { colors } = useTheme();
  const [results, setResults] = useState<StoredResults>(() =>
    parseStored(loadStored()),
  );
  const [checks, setChecks] = useState<Partial<Record<CheckId, CheckResult>>>(
    {},
  );
  const [running, setRunning] = useState(false);
  const [version, setVersion] = useState<string | null>(null);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);
  const [timerEnd, setTimerEnd] = useState<number | null>(null);
  const [hiddenFor, setHiddenFor] = useState<number | null>(null);
  const hiddenSince = useRef<number | null>(null);
  const [copyMsg, setCopyMsg] = useState<string | null>(null);
  const [wake, setWake] = useState<WakeTestState>({ phase: 'idle' });
  const wakeRelease = useRef<() => void>(() => {});
  const now = useNow(timerEnd !== null || wake.phase === 'running');

  const update = useCallback((next: StoredResults) => {
    setResults(next);
    saveStored(JSON.stringify(next));
  }, []);

  useEffect(() => {
    void getRunningVersion().then(setVersion);
  }, []);

  // Remember how long the screen was hidden, to compare with the timer after unlocking.
  useEffect(
    () =>
      onVisibility((hidden) => {
        if (hidden) hiddenSince.current = Date.now();
        else if (hiddenSince.current !== null) {
          setHiddenFor(Math.round((Date.now() - hiddenSince.current) / 1000));
          hiddenSince.current = null;
        }
      }),
    [],
  );

  async function runAll() {
    setRunning(true);
    const next: Partial<Record<CheckId, CheckResult>> = {};
    for (const id of CHECK_IDS) {
      next[id] = await runCheck(id);
      setChecks({ ...next });
    }
    setRunning(false);
  }

  async function searchUpdate() {
    const r = await checkForUpdate();
    setUpdateMsg(
      r === "available"
        ? t.updateAvailable
        : r === "none"
          ? t.updateNone
          : r === "error"
            ? t.updateError
            : t.updateUnsupported,
    );
  }

  function startTimer() {
    setHiddenFor(null);
    setTimerEnd(Date.now() + TIMER_S * 1000);
    scheduleBeep(TIMER_S);
  }

  function stopWake() {
    wakeRelease.current();
    wakeRelease.current = () => {};
  }

  async function startWake() {
    stopWake();
    const startedAt = Date.now();
    const r = await acquireWakeLock(() => setWake((w) => wakeTestLost(w, Date.now(), startedAt)));
    if (r.status === 'ok') {
      wakeRelease.current = r.release;
      setWake({ phase: 'running', endsAt: startedAt + WAKE_TEST_S * 1000 });
    } else {
      setWake({ phase: 'failed', detail: r.status === 'unsupported' ? 'unsupported' : r.detail });
    }
  }

  async function copy() {
    const text = buildReport(results, checks, CHECK_IDS, reportLabels, version);
    setCopyMsg((await copyText(text)) ? t.copied : t.copyFailed);
  }

  // The test ends by its fixed end time (derived, not counted), then the lock is given back.
  const wakeView = wakeTestAt(wake, now);
  const wakeDone = wakeView.phase === 'done';
  useEffect(() => {
    if (wakeDone) {
      wakeRelease.current();
      wakeRelease.current = () => {};
    }
  }, [wakeDone]);
  const wakeLeft = wakeView.phase === 'running' ? remainingSeconds(wakeView.endsAt, now) : 0;

  useEffect(() => () => wakeRelease.current(), []);

  const left = timerEnd === null ? null : remainingSeconds(timerEnd, now);
  const reportText = buildReport(
    results,
    checks,
    CHECK_IDS,
    reportLabels,
    version,
  );

  return (
    <View style={styles.wrap}>
      <SectionTitle>{t.title}</SectionTitle>
      <Muted>{t.intro}</Muted>

      <Text style={[styles.label, { color: colors.text }]}>{t.iosLabel}</Text>
      <TextInput
        accessibilityLabel={t.iosLabel}
        aria-label={t.iosLabel}
        value={results.iosVersion}
        onChangeText={(v) => update({ ...results, iosVersion: v.slice(0, 20) })}
        placeholder={t.iosPlaceholder}
        placeholderTextColor={colors.textMuted}
        style={[
          styles.input,
          {
            color: colors.text,
            borderColor: colors.border,
            backgroundColor: colors.surface,
          },
        ]}
      />

      <Card label={t.programTitle}>
        <Text style={[styles.heading, { color: colors.text }]}>
          {t.programTitle}
        </Text>
        <Muted>{t.programHint}</Muted>
        <Btn
          variant="primary"
          label={running ? t.running : t.runAll}
          disabled={running}
          onPress={() => void runAll()}
        />
        {CHECK_IDS.map((id) => {
          const c = checks[id];
          return (
            <View key={id} style={styles.checkRow}>
              <Text style={[styles.checkName, { color: colors.text }]}>
                {t.checks[id]}
              </Text>
              <Text
                style={[
                  styles.checkStatus,
                  { color: c?.status === "fail" ? colors.danger : colors.text },
                ]}
              >
                {c
                  ? `${c.status === "ok" ? "✓" : c.status === "fail" ? "✗" : "–"} ${t.statuses[c.status]}`
                  : t.notChecked}
              </Text>
            </View>
          );
        })}
        <View style={styles.checkRow}>
          <Text
            style={[styles.checkName, { color: colors.text }]}
          >{`${t.versionLabel}: ${version ?? t.notEntered}`}</Text>
        </View>
        <Btn label={t.checkUpdate} onPress={() => void searchUpdate()} />
        {updateMsg ? (
          <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>
            {updateMsg}
          </Text>
        ) : null}
      </Card>

      <Card label={t.wakeTitle}>
        <Text style={[styles.heading, { color: colors.text }]}>{t.wakeTitle}</Text>
        <Muted>{t.wakeBody}</Muted>
        {wakeView.phase === 'running' ? (
          <Btn
            label={t.wakeStop}
            onPress={() => {
              stopWake();
              setWake({ phase: 'idle' });
            }}
          />
        ) : (
          <Btn variant="primary" label={t.wakeStart} onPress={() => void startWake()} />
        )}
        {wakeView.phase === 'running' ? (
          <Text accessibilityLiveRegion="polite" style={[styles.clock, { color: colors.text }]}>
            {t.wakeLeft(formatClock(wakeLeft))}
          </Text>
        ) : null}
        {wakeView.phase === 'done' ? <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{t.wakeDone}</Text> : null}
        {wakeView.phase === 'lost' ? <Text accessibilityLiveRegion="polite" style={{ color: colors.danger }}>{`✗ ${t.wakeLost(wakeView.afterS)}`}</Text> : null}
        {wakeView.phase === 'failed' ? (
          <Text accessibilityLiveRegion="polite" style={{ color: colors.danger }}>
            {wakeView.detail === 'unsupported' ? t.wakeUnsupported : t.wakeFailed(wakeView.detail)}
          </Text>
        ) : null}
      </Card>

      <Card label={t.timerTitle}>
        <Text style={[styles.heading, { color: colors.text }]}>
          {t.timerTitle}
        </Text>
        <Muted>{t.timerBody}</Muted>
        <View style={styles.checkRow}>
          <Btn
            variant="primary"
            label={t.timerStart}
            onPress={startTimer}
            grow
          />
          <Btn label={t.beepNow} onPress={() => scheduleBeep(0)} grow />
        </View>
        {left !== null ? (
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.clock, { color: colors.text }]}
          >
            {left === 0 ? t.timerDone : t.timerLeft(formatClock(left))}
          </Text>
        ) : null}
        {hiddenFor !== null ? <Muted>{t.hiddenFor(hiddenFor)}</Muted> : null}
        {left !== null ? (
          <Btn label={t.timerReset} onPress={() => setTimerEnd(null)} />
        ) : null}
      </Card>

      <Card label={t.ownerTitle}>
        <Text style={[styles.heading, { color: colors.text }]}>
          {t.ownerTitle}
        </Text>
        <Muted>{t.ownerHint}</Muted>
        {OWNER_QUESTION_IDS.map((id) => {
          const hint = (t.questionHints as Record<string, string>)[id];
          const a = results.answers[id];
          return (
            <View
              key={id}
              accessibilityRole="none"
              role="group"
              aria-label={t.questions[id]}
              style={styles.question}
            >
              <Text style={[styles.checkName, { color: colors.text }]}>
                {t.questions[id]}
              </Text>
              {hint ? <Muted>{hint}</Muted> : null}
              <View style={styles.checkRow}>
                {(["yes", "no"] as Answer[]).map((v) => (
                  <Chip
                    key={v}
                    label={v === "yes" ? t.yes : t.no}
                    selected={a === v}
                    accessibilityLabel={`${t.questions[id]}: ${v === "yes" ? t.yes : t.no}`}
                    onPress={() =>
                      update(setAnswer(results, id, a === v ? null : v))
                    }
                    minWidth={72}
                  />
                ))}
              </View>
            </View>
          );
        })}
        <Text style={[styles.label, { color: colors.text }]}>
          {t.noteLabel}
        </Text>
        <TextInput
          accessibilityLabel={t.noteLabel}
          aria-label={t.noteLabel}
          value={results.testNote}
          onChangeText={(v) =>
            update({ ...results, testNote: v.slice(0, 200) })
          }
          placeholder={t.notePlaceholder}
          placeholderTextColor={colors.textMuted}
          style={[
            styles.input,
            {
              color: colors.text,
              borderColor: colors.border,
              backgroundColor: colors.surface,
            },
          ]}
        />
      </Card>

      <Btn label={t.copy} onPress={() => void copy()} />
      {copyMsg ? (
        <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>
          {copyMsg}
        </Text>
      ) : null}
      <Text style={[styles.heading, { color: colors.text }]}>
        {t.reportHeading}
      </Text>
      <Text
        selectable
        testID="phone-test-report"
        style={[
          styles.report,
          { color: colors.text, borderColor: colors.border },
        ]}
      >
        {reportText}
      </Text>
      <Muted>{t.publicNote}</Muted>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  label: { fontSize: 14, fontWeight: "600" },
  heading: { fontSize: 16, fontWeight: "700" },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  checkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  checkName: { fontSize: 14, flexShrink: 1, flexGrow: 1 },
  checkStatus: { fontSize: 14, fontWeight: "600" },
  question: { gap: 6, paddingVertical: 4 },
  clock: { fontSize: 28, fontWeight: "700", textAlign: "center" },
  report: { fontSize: 12, borderWidth: 1, borderRadius: 8, padding: 8 },
});
