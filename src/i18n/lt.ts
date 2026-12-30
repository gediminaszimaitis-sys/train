/** Shared framework texts only. TRAIN texts live in src/train/i18n/lt.ts. */
export const lt = {
  // The same words as in EAT (design base UI.1): the shared components read them.
  common: { back: 'Atgal', cancel: 'Atšaukti', saved: 'Įrašyta', unknown: 'nežinoma', search: 'Paieška', save: 'Įrašyti', close: 'Uždaryti' },
  env: { sampleData: 'Pavyzdiniai duomenys, ne tavo įrašai' },
  status: { verified: 'Patikrinta', estimated: 'Įvertinta', unclear: 'Neaišku' },
  ui: { fontsLoading: 'Kraunama…', statusError: 'Klaida' },
  states: {
    loading: 'Kraunama…',
    errorTitle: 'Kažkas nepavyko',
    errorHint: 'Pabandykite dar kartą.',
    retry: 'Bandyti dar kartą',
    offlineTitle: 'Be ryšio',
    offlineHint: 'Nėra ryšio su serveriu. Telefone išsaugota tai, kas ten yra; likusį parodysime, kai ryšys grįš.',
    dbOutdatedTitle: 'Duomenų bazė dar neatnaujinta',
    dbOutdatedHint: 'Reikia pritaikyti naujausią duomenų bazės migraciją.',
    errorCode: (code: string) => `Klaidos kodas: ${code}`,
  },
} as const;
