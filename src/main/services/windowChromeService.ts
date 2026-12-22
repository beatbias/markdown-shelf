import type { AppThemeId } from '@shared/types';
import { resolveWindowThemeChrome, TITLE_BAR_HEIGHT } from '@shared/windowChrome';

export interface NativeThemeBridge {
  setThemeSource(source: 'light' | 'dark'): void;
}

export interface ChromeWindowBridge {
  isDestroyed(): boolean;
  setBackgroundColor(backgroundColor: string): void;
  setTitleBarOverlay?(options: { color: string; symbolColor: string; height: number }): void;
}

export interface ThemeSettingsStore {
  getUiTheme(): AppThemeId;
  setUiTheme(themeId: AppThemeId): void;
}

export interface InitialWindowChromeOptions {
  backgroundColor: string;
  titleBarStyle?: 'hidden';
  trafficLightPosition?: { x: number; y: number };
  titleBarOverlay?: { color: string; symbolColor: string; height: number };
}

export class WindowChromeService {
  constructor(
    private readonly platform: NodeJS.Platform,
    private readonly settings: ThemeSettingsStore,
    private readonly nativeThemeBridge: NativeThemeBridge,
    private readonly getWindow: () => ChromeWindowBridge | null
  ) {}

  buildInitialWindowOptions(): InitialWindowChromeOptions {
    const chrome = resolveWindowThemeChrome(this.settings.getUiTheme());
    this.nativeThemeBridge.setThemeSource(chrome.isDark ? 'dark' : 'light');

    if (this.platform === 'darwin') {
      return {
        backgroundColor: chrome.appBg,
        titleBarStyle: 'hidden',
        trafficLightPosition: { x: 13, y: 10 }
      };
    }

    if (this.platform === 'win32') {
      return {
        backgroundColor: chrome.appBg,
        titleBarStyle: 'hidden',
        titleBarOverlay: {
          color: chrome.topbarBg,
          symbolColor: chrome.symbolColor,
          height: TITLE_BAR_HEIGHT
        }
      };
    }

    return {
      backgroundColor: chrome.appBg
    };
  }

  syncTheme(rawThemeId: string): void {
    const chrome = resolveWindowThemeChrome(rawThemeId);
    this.settings.setUiTheme(chrome.id);
    this.nativeThemeBridge.setThemeSource(chrome.isDark ? 'dark' : 'light');

    const win = this.getWindow();
    if (!win || win.isDestroyed()) {
      return;
    }

    win.setBackgroundColor(chrome.appBg);
    if (this.platform === 'win32' && typeof win.setTitleBarOverlay === 'function') {
      win.setTitleBarOverlay({
        color: chrome.topbarBg,
        symbolColor: chrome.symbolColor,
        height: TITLE_BAR_HEIGHT
      });
    }
  }
}
