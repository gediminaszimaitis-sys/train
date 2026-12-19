/** Shared framework texts only. TRAIN texts live in src/train/i18n/lt.ts. */
export const lt = {
  states: {
    loading: 'Kraunama…',
    errorTitle: 'Kažkas nepavyko',
    errorHint: 'Pabandykite dar kartą.',
    retry: 'Bandyti dar kartą',
    dbOutdatedTitle: 'Duomenų bazė dar neatnaujinta',
    dbOutdatedHint: 'Reikia pritaikyti naujausią duomenų bazės migraciją.',
    errorCode: (code: string) => `Klaidos kodas: ${code}`,
  },
} as const;
