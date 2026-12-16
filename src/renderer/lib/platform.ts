interface NavigatorLike {
  platform?: string;
  userAgent?: string;
}

function readNavigatorPlatformHint(): string {
  const nav = (globalThis as { navigator?: NavigatorLike }).navigator;
  if (!nav) {
    return '';
  }
  return nav.platform || nav.userAgent || '';
}

export function isMacPlatform(platform?: string | null): boolean {
  if (platform) {
    return platform === 'darwin';
  }
  return /mac/i.test(readNavigatorPlatformHint());
}

export function isWindowsPlatform(platform?: string | null): boolean {
  if (platform) {
    return platform === 'win32';
  }
  return /win/i.test(readNavigatorPlatformHint());
}

export function getModKeyLabel(platform?: string | null): 'Cmd' | 'Ctrl' {
  return isMacPlatform(platform) ? 'Cmd' : 'Ctrl';
}
