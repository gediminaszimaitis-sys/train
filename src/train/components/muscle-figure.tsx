import Body from 'react-native-body-highlighter';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { ALL_REGIONS, FIGURE_COLORS, figureFor, type Figure, type FigureSide, type MuscleInput } from '../domain/muscle-figure';
import { trainLt as lt } from '../i18n/lt';

const SCALE = 0.7; // 200 x 400 at scale 1: two figures of 140 px fit a 360 px screen

const nameOf = (code: string): string => (lt.muscles as Record<string, string>)[code] ?? code;

function One({ figure, side }: { figure: Figure; side: FigureSide }) {
  const { name } = useTheme();
  const c = FIGURE_COLORS[name];
  // The package paints each region in its own dark grey unless the region is given a fill, so every region gets one.
  const marked = new Map(figure[side].map((p) => [p.slug, p.level]));
  const data = ALL_REGIONS.map((slug) => {
    const level = marked.get(slug as never);
    return {
      slug,
      styles: level === 'main'
        ? { fill: c.main, stroke: c.mainStroke, strokeWidth: c.mainWidth }
        : level === 'helping'
          ? { fill: c.helping, stroke: c.helpingStroke, strokeWidth: c.helpingWidth }
          : { fill: c.empty },
    };
  });
  return (
    <View testID={`muscle-figure-${side}`} style={styles.one}>
      <Body data={data} gender="male" side={side} scale={SCALE} border={c.outline} defaultFill={c.empty} defaultStroke="none" defaultStrokeWidth={0} />
      <Text style={[styles.caption, { color: name === 'dark' ? '#A8B0BC' : '#4B5563' }]}>{side === 'front' ? lt.card.figureFront : lt.card.figureBack}</Text>
    </View>
  );
}

/**
 * The body from the front and from the back with the exercise's muscles marked. It is a picture: a screen reader gets one sentence that
 * names the muscles (the package's own labels are English and per body, not per muscle), and the drawing is hidden from it.
 */
export function MuscleFigure({ muscles }: { muscles: MuscleInput[] }) {
  const figure = figureFor(muscles);
  const names = (level: 'main' | 'helping') => muscles.filter((m) => (m.share >= 1) === (level === 'main')).map((m) => nameOf(m.muscle)).join(', ');
  return (
    <View role="img" accessible accessibilityLabel={lt.card.figureLabel(names('main'), names('helping'))} style={styles.row}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden style={styles.row}>
        <One figure={figure} side="front" />
        <One figure={figure} side="back" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-start', gap: 8 },
  one: { alignItems: 'center', gap: 4 },
  caption: { fontSize: 13 },
});
