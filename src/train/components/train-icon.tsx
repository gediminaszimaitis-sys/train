// TRAIN's own icons. The shared `Icon` (src/components/icon.tsx) is the same file as in EAT and stays untouched; the icons only TRAIN needs
// live here, drawn the same way (Lucide, line 1.75, square ends) and imported one by one from their own files (a test checks it).
import type { ComponentType } from 'react';
import { View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { STROKE } from '@/theme/shapes';
import { useTokens } from '@/theme/theme-override';

import Activity from 'lucide-react-native/icons/activity';
import ArrowLeftRight from 'lucide-react-native/icons/arrow-left-right';
import Bandage from 'lucide-react-native/icons/bandage';
import Calendar from 'lucide-react-native/icons/calendar';
import CalendarClock from 'lucide-react-native/icons/calendar-clock';
import CirclePlus from 'lucide-react-native/icons/circle-plus';
import Ellipsis from 'lucide-react-native/icons/ellipsis';
import HeartPulse from 'lucide-react-native/icons/heart-pulse';
import History from 'lucide-react-native/icons/history';
import Info from 'lucide-react-native/icons/info';
import List from 'lucide-react-native/icons/list';
import RotateCcw from 'lucide-react-native/icons/rotate-ccw';
import Settings from 'lucide-react-native/icons/settings';
import SlidersHorizontal from 'lucide-react-native/icons/sliders-horizontal';
import Timer from 'lucide-react-native/icons/timer';
import Trophy from 'lucide-react-native/icons/trophy';
import Unlink from 'lucide-react-native/icons/unlink';

type GlyphProps = { size?: number; color?: string; strokeWidth?: number; strokeLinecap?: 'butt' | 'round' | 'square'; strokeLinejoin?: 'miter' | 'round' | 'bevel' };

export const TRAIN_ICONS = {
  kardio: HeartPulse,
  sarasas: List,
  informacija: Info,
  atsieti: Unlink,
  pakeisti: ArrowLeftRight,
  nustatymai: Settings,
  parinktys: SlidersHorizontal,
  daugiau: Ellipsis,
  istorija: History,
  kalendorius: Calendar,
  kalendLaikas: CalendarClock,
  rekordas: Trophy,
  laikmatis: Timer,
  skausmas: Bandage,
  veikla: Activity,
  prideti: CirclePlus,
  atstatyti: RotateCcw,
} as const satisfies Record<string, ComponentType<GlyphProps>>;

export type TrainIconName = keyof typeof TRAIN_ICONS;

type Props = { name: TrainIconName; size?: number; color?: string; label?: string };

/** Same look and the same accessibility rule as `Icon`: with a `label` it is an image for screen readers, without one it is decoration. */
export function TrainIcon({ name, size = 20, color, label }: Props) {
  const t = useTokens();
  const Glyph = TRAIN_ICONS[name];
  const glyph = <Glyph size={size} color={color ?? t.color.text} strokeWidth={STROKE.icon} strokeLinecap="square" strokeLinejoin="miter" />;
  if (label) {
    return (
      <View accessible accessibilityRole="image" accessibilityLabel={label} aria-label={label} role="img">
        {glyph}
      </View>
    );
  }
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      {glyph}
    </View>
  );
}

export type GlyphName = IconName | TrainIconName;
const isTrain = (n: GlyphName): n is TrainIconName => n in TRAIN_ICONS;

/** One icon from either set (the shared one or TRAIN's own), for buttons that take an icon by name. */
export function GlyphIcon({ name, size, color, label }: { name: GlyphName; size?: number; color?: string; label?: string }) {
  return isTrain(name) ? <TrainIcon name={name} size={size} color={color} label={label} /> : <Icon name={name} size={size} color={color} label={label} />;
}
