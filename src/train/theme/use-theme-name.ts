import { useContext } from 'react';
import { useColorScheme } from 'react-native';

import { ThemeOverrideContext } from '@/theme/theme-override';
import type { ThemeName } from '@/theme/tokens';

/** The name of the current theme: the design preview's choice if there is one, else the phone's setting (same rule as `useTokens`). */
export function useThemeName(): ThemeName {
  const override = useContext(ThemeOverrideContext);
  const scheme = useColorScheme();
  return override ?? (scheme === 'dark' ? 'dark' : 'light');
}
