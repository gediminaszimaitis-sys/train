import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { ExerciseCardView } from './exercise-card-view';

type Ctx = { openCard: (exerciseId: string) => void };
const CardContext = createContext<Ctx>({ openCard: () => undefined });

/** The card of an exercise opens on top of whatever screen is open (a workout, a routine being edited) and closes back to it. */
export const useExerciseCard = (): Ctx => useContext(CardContext);

export function ExerciseCardHost({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const [id, setId] = useState<string | null>(null);
  const openCard = useCallback((x: string) => setId(x), []);
  const value = useMemo(() => ({ openCard }), [openCard]);
  return (
    <CardContext.Provider value={value}>
      {children}
      <Modal visible={id !== null} animationType="slide" onRequestClose={() => setId(null)}>
        <View style={[styles.sheet, { backgroundColor: colors.background }]}>
          <ScrollView contentContainerStyle={styles.content}>{id ? <ExerciseCardView key={id} exerciseId={id} onClose={() => setId(null)} onOpenOther={setId} /> : null}</ScrollView>
        </View>
      </Modal>
    </CardContext.Provider>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  content: { padding: 16, paddingBottom: 48 },
});
