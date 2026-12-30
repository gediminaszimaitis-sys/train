// For component tests that must see WHICH icon a message shows (error is not verified), not only its words: replaces the shared `Icon`
// and `TrainIcon` with a marker that carries the icon's name and its colour.
//   jest.mock('@/components/icon', () => require('@/train/test-support/icon-probe').iconModule);
//   const { iconNames, iconColor } = require('@/train/test-support/icon-probe');
import { View } from 'react-native';

type P = { name: string; color?: string };
export const iconModule = {
  Icon: ({ name, color }: P) => <View testID={`icon:${name}`} accessibilityHint={color ?? ''} />,
  ICON_NAMES: [],
};
export const trainIconModule = {
  TrainIcon: ({ name, color }: P) => <View testID={`icon:${name}`} accessibilityHint={color ?? ''} />,
  TRAIN_ICONS: {},
};
