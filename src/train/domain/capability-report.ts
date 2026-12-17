/**
 * Phone capability test: what the program checked itself vs. what only the owner can confirm.
 * Nothing here says an iPhone behaviour "works" unless the owner answered "yes".
 */
export type CheckStatus = "ok" | "fail" | "unsupported";
export type CheckResult = { status: CheckStatus; detail: string };
export type Answer = "yes" | "no";

export const OWNER_QUESTION_IDS = [
  "iconName",
  "awake",
  "beepUnlocked",
  "beepLocked",
  "timerAfterLock",
  "offline",
  "dataKept",
] as const;
export type OwnerQuestionId = (typeof OWNER_QUESTION_IDS)[number];

export type StoredResults = {
  iosVersion: string;
  answers: Partial<Record<OwnerQuestionId, Answer>>;
  testNote: string;
};

export const EMPTY_RESULTS: StoredResults = {
  iosVersion: "",
  answers: {},
  testNote: "",
};

/** Reads what was saved last time; anything unexpected is ignored rather than trusted. */
export function parseStored(raw: string | null): StoredResults {
  if (!raw) return EMPTY_RESULTS;
  try {
    const v = JSON.parse(raw) as Partial<StoredResults>;
    const answers: StoredResults["answers"] = {};
    for (const id of OWNER_QUESTION_IDS) {
      const a = v.answers?.[id];
      if (a === "yes" || a === "no") answers[id] = a;
    }
    return {
      iosVersion:
        typeof v.iosVersion === "string" ? v.iosVersion.slice(0, 20) : "",
      answers,
      testNote: typeof v.testNote === "string" ? v.testNote.slice(0, 200) : "",
    };
  } catch {
    return EMPTY_RESULTS;
  }
}

export function setAnswer(
  r: StoredResults,
  id: OwnerQuestionId,
  answer: Answer | null,
): StoredResults {
  const answers = { ...r.answers };
  if (answer === null) delete answers[id];
  else answers[id] = answer;
  return { ...r, answers };
}

export type ReportLabels = {
  title: string;
  ios: string;
  notEntered: string;
  programSection: string;
  ownerSection: string;
  checkNames: Record<string, string>;
  statuses: Record<CheckStatus, string>;
  questionNames: Record<OwnerQuestionId, string>;
  answers: { yes: string; no: string; none: string };
  notChecked: string;
  version: string;
};

/** Plain text the owner can paste into the chat or into SPRENDIMAI.md. */
export function buildReport(
  results: StoredResults,
  checks: Record<string, CheckResult | undefined>,
  checkOrder: string[],
  labels: ReportLabels,
  version: string | null,
): string {
  const lines = [
    labels.title,
    `${labels.ios}: ${results.iosVersion.trim() || labels.notEntered}`,
    `${labels.version}: ${version ?? labels.notEntered}`,
    "",
    labels.programSection,
  ];
  for (const id of checkOrder) {
    const c = checks[id];
    lines.push(
      `- ${labels.checkNames[id] ?? id}: ${c ? `${labels.statuses[c.status]} (${c.detail})` : labels.notChecked}`,
    );
  }
  lines.push("", labels.ownerSection);
  for (const id of OWNER_QUESTION_IDS) {
    const a = results.answers[id];
    lines.push(
      `- ${labels.questionNames[id]}: ${a ? labels.answers[a] : labels.answers.none}`,
    );
  }
  return lines.join("\n");
}
