import type { AuthStorage } from './auth-storage';

/** The browser's own storage; blocked or full storage must not crash the app. */
export const authStorage: AuthStorage = {
  getItem: (key) => {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: (key, value) => {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // ignored: sign-in then lasts until the page is closed
    }
  },
  removeItem: (key) => {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignored
    }
  },
};
