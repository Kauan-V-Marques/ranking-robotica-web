// Theme preference: "auto" follows the system, "light"/"dark" are forced by the user.

export const THEMES = ['auto', 'light', 'dark'];
export const THEME_KEY = 'ranking-theme';
export const THEME_LABELS = { auto: 'Tema automático', light: 'Tema claro', dark: 'Tema escuro' };

export function nextTheme(current) {
  const index = THEMES.indexOf(current);
  return THEMES[(index + 1) % THEMES.length];
}

/** The theme actually shown for a preference. */
export function resolveTheme(preference, prefersDark) {
  if (preference === 'light' || preference === 'dark') return preference;
  return prefersDark ? 'dark' : 'light';
}

/** Storage can be missing or throw (private mode, disabled cookies): fall back to "auto". */
export function readTheme(storage) {
  try {
    const value = storage?.getItem(THEME_KEY);
    return THEMES.includes(value) ? value : 'auto';
  } catch {
    return 'auto';
  }
}

export function saveTheme(storage, theme) {
  try {
    if (theme === 'auto') storage?.removeItem(THEME_KEY);
    else storage?.setItem(THEME_KEY, theme);
    return true;
  } catch {
    return false;
  }
}
