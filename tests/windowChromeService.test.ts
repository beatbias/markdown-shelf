import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveWindowThemeChrome, TITLE_BAR_HEIGHT } from '@shared/windowChrome';
import { SettingsService, type SecretCipher } from '../src/main/services/settingsService';
import {
  WindowChromeService,
  type ChromeWindowBridge
} from '../src/main/services/windowChromeService';

const mockCipher: SecretCipher = {
  isAvailable: () => true,
  encrypt: (plain) => Buffer.from(plain, 'utf8').toString('base64'),
  decrypt: (b64) => Buffer.from(b64, 'base64').toString('utf8')
};

describe('windowChrome & WindowChromeService', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'markdown-shelf-chrome-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('5종 테마 팔레트 매핑을 반환하고 알 수 없는 테마 ID는 light로 폴백한다', () => {
    expect(resolveWindowThemeChrome('nord')).toEqual({
      id: 'nord',
      isDark: true,
      topbarBg: '#242933',
      appBg: '#2e3440',
      symbolColor: '#eceff4'
    });
    expect(resolveWindowThemeChrome('sepia').isDark).toBe(false);
    expect(resolveWindowThemeChrome('unknown-theme').id).toBe('light');
  });

  it('macOS(darwin)에서 hidden 타이틀바와 신호등 좌표를 생성하고 테마 변경을 영속화한다', () => {
    const settings = new SettingsService(tempDir, mockCipher);
    const setThemeSource = vi.fn();
    const setBackgroundColor = vi.fn();

    let win: ChromeWindowBridge | null = null;
    const service = new WindowChromeService(
      'darwin',
      settings,
      { setThemeSource },
      () => win
    );

    const initialOpts = service.buildInitialWindowOptions();
    expect(initialOpts).toEqual({
      backgroundColor: '#ffffff',
      titleBarStyle: 'hidden',
      trafficLightPosition: { x: 13, y: 10 }
    });
    expect(setThemeSource).toHaveBeenLastCalledWith('light');

    win = {
      isDestroyed: () => false,
      setBackgroundColor
    };
    service.syncTheme('nord');

    expect(setThemeSource).toHaveBeenLastCalledWith('dark');
    expect(setBackgroundColor).toHaveBeenCalledWith('#2e3440');
    expect(settings.getUiTheme()).toBe('nord');

    // 재시작 시 저장된 uiTheme(nord)로 초기 창 옵션이 즉시 생성되는지 검증
    const reloadedSettings = new SettingsService(tempDir, mockCipher);
    const restartedService = new WindowChromeService(
      'darwin',
      reloadedSettings,
      { setThemeSource },
      () => null
    );
    expect(restartedService.buildInitialWindowOptions().backgroundColor).toBe('#2e3440');
  });

  it('Windows(win32)에서 titleBarOverlay 색상과 높이를 초기 생성 및 실시간 전환 시 모두 갱신한다', () => {
    const settings = new SettingsService(tempDir, mockCipher);
    const setThemeSource = vi.fn();
    const setBackgroundColor = vi.fn();
    const setTitleBarOverlay = vi.fn();

    const win: ChromeWindowBridge = {
      isDestroyed: () => false,
      setBackgroundColor,
      setTitleBarOverlay
    };

    const service = new WindowChromeService(
      'win32',
      settings,
      { setThemeSource },
      () => win
    );

    const initialOpts = service.buildInitialWindowOptions();
    expect(initialOpts).toEqual({
      backgroundColor: '#ffffff',
      titleBarStyle: 'hidden',
      titleBarOverlay: {
        color: '#f8fafc',
        symbolColor: '#0f172a',
        height: TITLE_BAR_HEIGHT
      }
    });

    service.syncTheme('forest');
    expect(setThemeSource).toHaveBeenLastCalledWith('dark');
    expect(setBackgroundColor).toHaveBeenCalledWith('#0d1815');
    expect(setTitleBarOverlay).toHaveBeenCalledWith({
      color: '#0f1d19',
      symbolColor: '#e6f4ee',
      height: TITLE_BAR_HEIGHT
    });
  });
});
