import { wakeTestAt, wakeTestLost } from '../domain/wake-test';
import {
  buildReport,
  EMPTY_RESULTS,
  parseStored,
  setAnswer,
  type ReportLabels,
} from "../domain/capability-report";
import { isWorkoutActive, shouldShowUpdate } from "../domain/update-policy";
import { trainLt as lt } from "../i18n/lt";

describe("update policy", () => {
  it("shows the prompt when an update exists and no workout is being recorded", () => {
    expect(shouldShowUpdate(true, null)).toBe(true);
    expect(shouldShowUpdate(true, { status: "done" })).toBe(true);
  });
  it("never shows it during an active or finishing workout", () => {
    expect(shouldShowUpdate(true, { status: "active" })).toBe(false);
    expect(shouldShowUpdate(true, { status: "finishing" })).toBe(false);
    expect(isWorkoutActive({ status: "active" })).toBe(true);
  });
  it("shows nothing when there is no update", () => {
    expect(shouldShowUpdate(false, null)).toBe(false);
  });
});

describe("phone test results", () => {
  const t = lt.phoneTest;
  const labels: ReportLabels = {
    title: t.reportTitle,
    ios: t.ios,
    notEntered: t.notEntered,
    programSection: t.programSection,
    ownerSection: t.ownerSection,
    checkNames: t.checks,
    statuses: t.statuses,
    questionNames: t.questions,
    answers: { yes: t.yes, no: t.no, none: t.answerNone },
    notChecked: t.notChecked,
    version: t.versionLabel,
  };

  it("ignores broken or foreign stored data", () => {
    expect(parseStored(null)).toEqual(EMPTY_RESULTS);
    expect(parseStored("not json")).toEqual(EMPTY_RESULTS);
    expect(
      parseStored(
        '{"answers":{"awake":"maybe","offline":"yes","x":"yes"},"iosVersion":5}',
      ).answers,
    ).toEqual({ offline: "yes" });
  });

  it("keeps answers and lets the owner take one back", () => {
    const a = setAnswer(EMPTY_RESULTS, "awake", "yes");
    expect(a.answers.awake).toBe("yes");
    expect(setAnswer(a, "awake", null).answers).toEqual({});
  });

  it('reports unanswered owner questions as "not tried", never as working', () => {
    const text = buildReport(
      { ...EMPTY_RESULTS, iosVersion: "18.2" },
      { secure: { status: "ok", detail: "https" } },
      ["secure", "wakeLock"],
      labels,
      "abc123",
    );
    expect(text).toContain("iOS versija: 18.2");
    expect(text).toContain("Saugus ryšys (https): gerai (https)");
    expect(text).toContain(
      `Ekrano budėjimas: užklausa priimta: ${t.notChecked}`,
    );
    expect(text).toContain(
      `Pyptelėjimą girdėjau užrakinus telefoną: ${t.answerNone}`,
    );
    expect(text).not.toContain(`: ${t.yes}`);
  });
});

describe('wake test', () => {
  it('ends by its fixed end time', () => {
    const run = { phase: 'running', endsAt: 1000 } as const;
    expect(wakeTestAt(run, 999)).toBe(run);
    expect(wakeTestAt(run, 1000)).toEqual({ phase: 'done' });
  });
  it('reports a lock the phone took back, and ignores it when not running', () => {
    expect(wakeTestLost({ phase: 'running', endsAt: 120_000 }, 31_400, 0)).toEqual({ phase: 'lost', afterS: 31 });
    expect(wakeTestLost({ phase: 'done' }, 5, 0)).toEqual({ phase: 'done' });
  });
});
