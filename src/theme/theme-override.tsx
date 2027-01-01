import { createContext, useContext } from 'react';
import { useColorScheme } from 'react-native';

import { tokens, type ThemeName, type Tokens } from './tokens';

/** Only the design preview (/dizainas) sets this, to show the other theme without changing the phone's setting. */
export const ThemeOverrideContext = createContext<ThemeName | null>(null);

/** The name of the current theme: the preview's choice if there is one, else the phone's setting. */
export function useThemeName(): ThemeName {
  const override = useContext(ThemeOverrideContext);
  const scheme = useColorScheme();
  return override ?? (scheme === 'dark' ? 'dark' : 'light');
}

/** The tokens of the current theme. */
export function useTokens(): Tokens {
  return tokens[useThemeName()];
}
