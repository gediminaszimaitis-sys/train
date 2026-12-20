import { authStorage } from '@/platform/auth-storage';

/**
 * The id of the user who last signed in on this phone. The server may refuse the saved session (the key is then removed),
 * but the workouts on the phone belong to this user and stay visible; only the owner's own "Sign out" forgets it.
 */
export const LAST_USER_KEY = 'train.auth.lastUserId';

export const rememberedUserId = (): string | null => authStorage.getItem(LAST_USER_KEY);
export const rememberUserId = (id: string): void => {
  if (authStorage.getItem(LAST_USER_KEY) !== id) authStorage.setItem(LAST_USER_KEY, id);
};
export const forgetUserId = (): void => authStorage.removeItem(LAST_USER_KEY);
