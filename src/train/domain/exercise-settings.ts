/** Exercise settings (K3): the editor's text fields, their checking, and what is sent. Pure. An empty field means "the default" (null), never 0. */
import { formatDecimal, parseDecimal } from './numbers';
import { newId } from './ids';
import { DEFAULT_REST_S } from './rest-timer';
import { DEFAULT_WEIGHT_STEP_KG } from './weight-step';

export type SettingsRow = {
  exercise_id: string;
  rep_min: number | null;
  rep_max: number | null;
  target_rpe: number | null;
  rest_s: number | null;
  button_step_kg: number;
  step_kg: number | null;
  revision: number;
  last_change_id: string | null;
  updated_at?: string;
};

export type Field = 'restS' | 'buttonStep' | 'repMin' | 'repMax' | 'targetRpe' | 'stepKg';
export const FIELDS: Field[] = ['restS', 'repMin', 'repMax', 'targetRpe', 'buttonStep', 'stepKg'];

export type SettingsPayload = {
  change_id: string;
  base_revision: number | null;
  settings: { exercise_id: string; rep_min: number | null; rep_max: number | null; target_rpe: number | null; rest_s: number | null; button_step_kg: number | null; step_kg: number | null };
};

export type SettingsDraft = {
  exerciseId: string;
  text: Record<Field, string>;
  baseRevision: number | null;
  changeId: string;
  pending: SettingsPayload | null;
};

const blank: Record<Field, string> = { restS: '', buttonStep: '', repMin: '', repMax: '', targetRpe: '', stepKg: '' };
const show = (n: number | null): string => (n === null ? '' : formatDecimal(n));

/** The draft of an exercise: from its saved row, or with every field empty (all defaults) when it has none. */
export function settingsDraft(exerciseId: string, row: SettingsRow | null): SettingsDraft {
  return {
    exerciseId, baseRevision: row?.revision ?? null, changeId: newId(), pending: null,
    text: row
      ? {
          restS: show(row.rest_s), repMin: show(row.rep_min), repMax: show(row.rep_max), targetRpe: show(row.target_rpe),
          // the default step is shown as an empty field, so "default" and "1,25 typed in" are not two different states
          buttonStep: row.button_step_kg === DEFAULT_WEIGHT_STEP_KG ? '' : show(row.button_step_kg), stepKg: show(row.step_kg),
        }
      : { ...blank },
  };
}

/** "Back to the default": every field empty. */
export const resetDraft = (d: SettingsDraft): SettingsDraft => ({ ...d, text: { ...blank } });

export type Parsed = { values: Record<Field, number | null>; invalid: Field[] };

const decimals = (n: number) => Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-9;

export function parseDraft(d: SettingsDraft): Parsed {
  const values = {} as Record<Field, number | null>;
  const invalid: Field[] = [];
  for (const f of FIELDS) {
    const t = d.text[f].trim();
    if (t === '') {
      values[f] = null;
      continue;
    }
    const n = parseDecimal(t);
    values[f] = n;
    if (n === null) invalid.push(f);
  }
  const v = values;
  const int = (n: number | null) => n === null || Number.isInteger(n);
  const bad = (f: Field, ok: boolean) => ok || invalid.includes(f) || void invalid.push(f);
  if (v.restS !== null) bad('restS', int(v.restS) && v.restS >= 0 && v.restS <= 3600);
  if (v.repMin !== null) bad('repMin', int(v.repMin) && v.repMin >= 1 && v.repMin <= 1000);
  if (v.repMax !== null) bad('repMax', int(v.repMax) && v.repMax >= 1 && v.repMax <= 1000);
  if (v.repMin !== null && v.repMax !== null && v.repMax < v.repMin) bad('repMax', false);
  if (v.targetRpe !== null) bad('targetRpe', v.targetRpe >= 1 && v.targetRpe <= 10 && Number.isInteger(v.targetRpe * 2));
  if (v.buttonStep !== null) bad('buttonStep', v.buttonStep >= 0.5 && v.buttonStep <= 10 && decimals(v.buttonStep));
  if (v.stepKg !== null) bad('stepKg', v.stepKg > 0 && v.stepKg <= 100 && decimals(v.stepKg));
  return { values, invalid };
}

export function toPayload(d: SettingsDraft): SettingsPayload {
  const { values: v } = parseDraft(d);
  return {
    change_id: d.changeId, base_revision: d.baseRevision,
    settings: { exercise_id: d.exerciseId, rep_min: v.repMin, rep_max: v.repMax, target_rpe: v.targetRpe, rest_s: v.restS, button_step_kg: v.buttonStep, step_kg: v.stepKg },
  };
}

export const sameContent = (a: SettingsPayload, b: SettingsPayload): boolean => JSON.stringify(a.settings) === JSON.stringify(b.settings);

/** Is the draft different from what is saved? (A missing row and a row with all defaults are the same.) */
export function isChanged(d: SettingsDraft, row: SettingsRow | null): boolean {
  const a = toPayload(d);
  const b = toPayload(settingsDraft(d.exerciseId, row));
  return !sameContent(a, b);
}

/** One line for a list: only what differs from the defaults. */
export function summaryParts(row: SettingsRow | null): { rest: number; restDefault: boolean; step: number; stepDefault: boolean; reps: string | null; rpe: number | null } {
  return {
    rest: row?.rest_s ?? DEFAULT_REST_S, restDefault: row?.rest_s == null,
    step: row?.button_step_kg ?? DEFAULT_WEIGHT_STEP_KG, stepDefault: (row?.button_step_kg ?? DEFAULT_WEIGHT_STEP_KG) === DEFAULT_WEIGHT_STEP_KG,
    reps: row && (row.rep_min !== null || row.rep_max !== null) ? `${row.rep_min ?? '…'}–${row.rep_max ?? '…'}` : null,
    rpe: row?.target_rpe ?? null,
  };
}
