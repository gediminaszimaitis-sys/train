import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import {
  applyUpdate,
  registerServiceWorker,
  subscribeUpdate,
} from "@/platform/pwa";
import { useTheme } from "@/theme/use-theme";
import { useSketch } from "@/train/data/sketch-store";
import { shouldShowUpdate } from "@/train/domain/update-policy";
import { trainLt as lt } from "@/train/i18n/lt";
import { Btn } from "./ui";

/** Offers the new app version, but never in the middle of a workout. */
export function UpdateBanner() {
  const { colors } = useTheme();
  const s = useSketch();
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    registerServiceWorker();
    return subscribeUpdate(setAvailable);
  }, []);

  if (!shouldShowUpdate(available, s.state.draft)) return null;
  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.box,
        { backgroundColor: colors.surface, borderColor: colors.primary },
      ]}
    >
      <Btn
        variant="primary"
        label={lt.update.button}
        onPress={applyUpdate}
        grow
      />
      <Text style={[styles.hint, { color: colors.textMuted }]}>
        {lt.update.hint}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { padding: 8, gap: 4, borderBottomWidth: 2 },
  hint: { fontSize: 12 },
});
