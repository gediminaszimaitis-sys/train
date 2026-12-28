import { fireEvent, render, screen } from '@testing-library/react-native';

import { WeeklyFigure } from '../components/weekly-figure';
import type { MuscleRow } from '../domain/progress';
import { trainLt as lt } from '../i18n/lt';

// 8 weeks, oldest first: the last is the current week so far, the one before it the last full week.
const row = (muscle: string, full: number, now: number, status: MuscleRow['status'] = 'ok'): MuscleRow => ({ muscle, weeks: [0, 0, 0, 0, 0, 0, full, now], baseline: null, status, guessed: false });
const rows: MuscleRow[] = [
  row('chest', 12, 2),
  row('biceps', 6, 0),
  row('triceps', 3, 1),
  row('quads', 0, 8, 'lagging'),
  row('hip_flexors', 7, 0),
];

describe('WeeklyFigure', () => {
  it('last full week: the bands in words, lagging muscles named, muscles without a region told, one sentence for the screen reader', async () => {
    await render(<WeeklyFigure rows={rows} />);
    for (const [name, range] of [[lt.progress.levelNone, lt.progress.rangeNone], [lt.progress.levelLow, lt.progress.rangeLow], [lt.progress.levelMid, lt.progress.rangeMid], [lt.progress.levelHigh, lt.progress.rangeHigh]]) {
      expect(screen.getByText(lt.progress.legendLine(name, range))).toBeTruthy();
    }
    expect(screen.getByText(lt.progress.figLaggingLegend)).toBeTruthy();
    expect(screen.getByText(lt.progress.figLagging('Keturgalvis'))).toBeTruthy(); // a muscle with 0 sets last week that lagged
    expect(screen.getByText(lt.progress.figNoRegion(lt.progress.figNoRegionItem('Klubo lenkiamieji', lt.progress.levelMid)))).toBeTruthy();
    expect(screen.getByText(lt.progress.figFraction)).toBeTruthy();
    expect(screen.getByLabelText(lt.progress.figLabel(
      'praėjusi savaitė',
      `${lt.progress.levelHigh}: Krūtinė. ${lt.progress.levelMid}: Bicepsas, Klubo lenkiamieji. ${lt.progress.levelLow}: Tricepsas. ${lt.progress.figLagging('Keturgalvis')}`,
    ))).toBeTruthy();
  });

  it('this week so far: nobody is "lagging", and it says why', async () => {
    await render(<WeeklyFigure rows={rows} />);
    await fireEvent.press(screen.getByRole('button', { name: new RegExp(lt.progress.figPickNow) }));
    expect(screen.getByText(lt.progress.figNowNotJudged)).toBeTruthy();
    expect(screen.queryByText(lt.progress.figLagging('Keturgalvis'))).toBeNull();
    expect(screen.queryByText(lt.progress.figLaggingNone)).toBeNull();
    expect(screen.getByLabelText(new RegExp('ši savaitė iki šiol\\. Vidutiniškai: Keturgalvis\\.'))).toBeTruthy(); // 8 sets this week
  });

  it('no lagging muscle: it says "nėra"; an empty week says so', async () => {
    await render(<WeeklyFigure rows={[row('chest', 0, 0)]} />);
    expect(screen.getByText(lt.progress.figLaggingNone)).toBeTruthy();
    expect(screen.getByText(lt.progress.figEmptyWeek)).toBeTruthy();
  });
});
