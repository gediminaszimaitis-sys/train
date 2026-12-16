export const trainLt = {
  app: { name: 'TRAIN' },
  tabs: {
    today: 'Šiandien',
    workout: 'Treniruotė',
    history: 'Istorija',
    progress: 'Pažanga',
    settings: 'Nustatymai',
  },
  screens: {
    today: { title: 'Šiandien', emptyTitle: 'Šiandien treniruotės dar nėra', emptyHint: 'Čia pradėsite treniruotę ir matysite dienos planą.' },
    workout: { title: 'Treniruotė', emptyTitle: 'Nėra pradėtos treniruotės', emptyHint: 'Čia registruosite pratimus, serijas ir poilsį.' },
    history: { title: 'Istorija', emptyTitle: 'Treniruočių dar nėra', emptyHint: 'Čia matysite atliktas treniruotes ir įkelsite Hevy istoriją.' },
    progress: { title: 'Pažanga', emptyTitle: 'Dar nėra duomenų', emptyHint: 'Čia matysite pratimų pažangą ir savaitės krūvį.' },
    settings: { title: 'Nustatymai', emptyTitle: 'Nustatymų dar nėra', emptyHint: 'Čia bus pratimai, rutinos ir paskyra.' },
  },
} as const;
