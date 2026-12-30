import { StyleSheet, View } from "react-native";

import { applyUpdate } from "@/platform/pwa";
import { useTokens } from '@/theme/theme-override';
import { useUpdate } from "@/train/data/update";
import { shouldOfferUpdate } from "@/train/domain/update-policy";
import { trainLt as lt } from "@/train/i18n/lt";
import { Btn } from "./ui";
import { Text } from '@/components/text';

/** Offers the new app version, but never in the middle of a workout. */
export function UpdateBanner() {
  const tok = useTokens();
  const { available, workoutActive } = useUpdate();
  if (!shouldOfferUpdate(available, workoutActive)) return null;
  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.box,
        { backgroundColor: tok.color.surface, borderColor: tok.color.primary },
      ]}
    >
      <Btn
        variant="primary"
        label={lt.update.button}
        onPress={applyUpdate}
        grow
      />
      <Text variant="micro" tone="textMuted">
        {lt.update.hint}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { padding: 8, gap: 4, borderBottomWidth: 2 },
});
