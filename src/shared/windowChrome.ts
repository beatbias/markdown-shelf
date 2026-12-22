import type { AppThemeId } from './types';

export const TITLE_BAR_HEIGHT = 36;

export interface WindowThemeChrome {
  id: AppThemeId;
  isDark: boolean;
  topbarBg: string;
  appBg: string;
  symbolColor: string;
}

export const WINDOW_THEME_CHROME: Record<AppThemeId, WindowThemeChrome> = {
  light: {
    id: 'light',
    isDark: false,
    topbarBg: '#f8fafc',
    appBg: '#ffffff',
    symbolColor: '#0f172a'
  },
  sepia: {
    id: 'sepia',
    isDark: false,
    topbarBg: '#eee4cf',
    appBg: '#f8f3e8',
    symbolColor: '#3b2f21'
  },
  dark: {
    id: 'dark',
    isDark: true,
    topbarBg: '#0f172a',
    appBg: '#020617',
    symbolColor: '#f1f5f9'
  },
  nord: {
    id: 'nord',
    isDark: true,
    topbarBg: '#242933',
    appBg: '#2e3440',
    symbolColor: '#eceff4'
  },
  forest: {
    id: 'forest',
    isDark: true,
    topbarBg: '#0f1d19',
    appBg: '#0d1815',
    symbolColor: '#e6f4ee'
  }
};

export function isAppThemeId(value: string): value is AppThemeId {
  return Object.prototype.hasOwnProperty.call(WINDOW_THEME_CHROME, value);
}

export function resolveWindowThemeChrome(themeId?: string | null): WindowThemeChrome {
  if (themeId && isAppThemeId(themeId)) {
    return WINDOW_THEME_CHROME[themeId];
  }
  return WINDOW_THEME_CHROME.light;
}
