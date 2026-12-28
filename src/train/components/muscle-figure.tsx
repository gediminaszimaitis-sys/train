import Body from 'react-native-body-highlighter';
import { bodyBack } from 'react-native-body-highlighter/dist/assets/bodyBack';
import { bodyFront } from 'react-native-body-highlighter/dist/assets/bodyFront';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '@/theme/use-theme';
import { ALL_REGIONS, FIGURE_COLORS, figureFor, type FigureSide, type FigureSlug, type MuscleInput } from '../domain/muscle-figure';
import { trainLt as lt } from '../i18n/lt';

const SCALE = 0.7; // 200 x 400 at scale 1: two figures of 140 px fit a 360 px screen
const nameOf = (code: string): string => (lt.muscles as Record<string, string>)[code] ?? code;

/** How one region is painted. `dashed`: a dashed outline drawn on top of it (the package cannot dash, so it is a second layer). */
export type RegionStyle = { slug: FigureSlug; fill: string; stroke?: string; strokeWidth?: number; dashed?: string };

const outlineOf = (side: FigureSide, slug: string): string[] => {
  const part = (side === 'front' ? bodyFront : bodyBack).find((p) => p.slug === slug);
  return [...(part?.path?.common ?? []), ...(part?.path?.left ?? []), ...(part?.path?.right ?? [])];
};

function One({ side, regions, empty, outline, captionColor }: { side: FigureSide; regions: RegionStyle[]; empty: string; outline: string; captionColor: string }) {
  // The package paints each region in its own dark grey unless the region is given a fill, so every region gets one.
  const by = new Map(regions.map((r) => [r.slug, r]));
  const data = ALL_REGIONS.map((slug) => {
    const r = by.get(slug as FigureSlug);
    return { slug, styles: r ? { fill: r.fill, ...(r.stroke ? { stroke: r.stroke, strokeWidth: r.strokeWidth ?? 1 } : {}) } : { fill: empty } };
  });
  const dashed = regions.filter((r) => r.dashed);
  return (
    <View testID={`muscle-figure-${side}`} style={styles.one}>
      <View>
        <Body data={data} gender="male" side={side} scale={SCALE} border={outline} defaultFill={empty} defaultStroke="none" defaultStrokeWidth={0} />
        {dashed.length > 0 ? (
          <Svg pointerEvents="none" viewBox={side === 'front' ? '0 0 724 1448' : '724 0 724 1448'} width={200 * SCALE} height={400 * SCALE} style={StyleSheet.absoluteFill}>
            {dashed.flatMap((r) => outlineOf(side, r.slug).map((d, i) => (
              <Path key={`${r.slug}${i}`} d={d} fill="none" stroke={r.dashed} strokeWidth={4} strokeDasharray="14 9" vectorEffect="non-scaling-stroke" />
            )))}
          </Svg>
        ) : null}
      </View>
      <Text style={[styles.caption, { color: captionColor }]}>{side === 'front' ? lt.card.figureFront : lt.card.figureBack}</Text>
    </View>
  );
}

/** The body from the front and from the back. A picture: the screen reader gets `label` (one sentence) and the drawing is hidden from it. */
export function RegionFigure({ front, back, label, empty, outline }: { front: RegionStyle[]; back: RegionStyle[]; label: string; empty: string; outline: string }) {
  const { name } = useTheme();
  const captionColor = name === 'dark' ? '#A8B0BC' : '#4B5563';
  return (
    <View role="img" accessible accessibilityLabel={label} style={styles.row}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden style={styles.row}>
        <One side="front" regions={front} empty={empty} outline={outline} captionColor={captionColor} />
        <One side="back" regions={back} empty={empty} outline={outline} captionColor={captionColor} />
      </View>
    </View>
  );
}

/** The exercise card's figure: main muscles strong with a thick outline, helping muscles paler with a thin one. */
export function MuscleFigure({ muscles }: { muscles: MuscleInput[] }) {
  const { name } = useTheme();
  const c = FIGURE_COLORS[name];
  const figure = figureFor(muscles);
  const names = (level: 'main' | 'helping') => muscles.filter((m) => (m.share >= 1) === (level === 'main')).map((m) => nameOf(m.muscle)).join(', ');
  const style = (side: 'front' | 'back'): RegionStyle[] => figure[side].map((p) => (p.level === 'main'
    ? { slug: p.slug, fill: c.main, stroke: c.mainStroke, strokeWidth: c.mainWidth }
    : { slug: p.slug, fill: c.helping, stroke: c.helpingStroke, strokeWidth: c.helpingWidth }));
  return <RegionFigure front={style('front')} back={style('back')} label={lt.card.figureLabel(names('main'), names('helping'))} empty={c.empty} outline={c.outline} />;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-start', gap: 8 },
  one: { alignItems: 'center', gap: 4 },
  caption: { fontSize: 13 },
});
