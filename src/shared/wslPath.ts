export type WslUncHost = 'wsl.localhost' | 'wsl$';

const WSL_UNC_PATTERN = /^(?:\\\\|\/\/)(wsl\.localhost|wsl\$)[\\/]([^\\/]+)(?:[\\/](.*))?$/i;
const DISTRO_NAME_PATTERN = /^[a-zA-Z0-9._-]+$/;

/**
 * 경로가 Windows WSL UNC 경로(\\wsl.localhost\... 또는 \\wsl$\...)인지 판별한다.
 */
export function isWslUncPath(targetPath: string): boolean {
  if (!targetPath) return false;
  return /^(?:\\\\|\/\/)wsl(?:\.localhost|\$)[\\/]/i.test(targetPath.trim());
}

/**
 * 명령어 인젝션 방지를 위해 WSL 배포판 이름을 검증한다.
 */
export function isValidWslDistroName(distro: string): boolean {
  const trimmed = distro.trim();
  return trimmed.length > 0 && trimmed.length <= 128 && DISTRO_NAME_PATTERN.test(trimmed);
}

/**
 * Linux 경로(/home/user/docs 또는 ~/docs)를 정규화한다.
 */
export function normalizeLinuxPath(rawPath: string, linuxHome = '/'): string {
  const trimmed = rawPath.trim();
  const baseHome = linuxHome.trim().replace(/\/+$/, '') || '/';

  let candidate = trimmed;
  if (!candidate || candidate === '~') {
    candidate = baseHome;
  } else if (candidate.startsWith('~/')) {
    candidate = `${baseHome === '/' ? '' : baseHome}/${candidate.slice(2)}`;
  }

  candidate = candidate.replace(/\\/g, '/');
  if (!candidate.startsWith('/')) {
    candidate = `${baseHome === '/' ? '' : baseHome}/${candidate}`;
  }

  const segments: string[] = [];
  for (const part of candidate.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      segments.pop();
    } else {
      segments.push(part);
    }
  }
  return `/${segments.join('/')}`;
}

/**
 * WSL 배포판 이름과 Linux 절대 경로를 Windows UNC 경로로 변환한다.
 */
export function buildWslUncPath(
  distro: string,
  linuxPath: string,
  host: WslUncHost = 'wsl.localhost'
): string {
  if (!isValidWslDistroName(distro)) {
    throw new Error(`유효하지 않은 WSL 배포판 이름입니다: ${distro}`);
  }
  const normalizedLinux = normalizeLinuxPath(linuxPath);
  const windowsSuffix =
    normalizedLinux === '/' ? '' : normalizedLinux.replace(/\//g, '\\');
  return `\\\\${host}\\${distro.trim()}${windowsSuffix}`;
}

/**
 * Windows WSL UNC 경로에서 배포판 이름과 Linux 절대 경로를 추출한다.
 */
export function parseWslUncPath(
  uncPath: string
): { host: WslUncHost; distro: string; linuxPath: string } | null {
  const match = uncPath.trim().match(WSL_UNC_PATTERN);
  if (!match) return null;
  const host: WslUncHost = match[1].toLowerCase() === 'wsl$' ? 'wsl$' : 'wsl.localhost';
  const distro = match[2];
  const rest = match[3] ? `/${match[3].replace(/\\/g, '/')}` : '/';
  return {
    host,
    distro,
    linuxPath: normalizeLinuxPath(rest)
  };
}

/**
 * Linux 절대 경로의 상위 디렉터리 경로를 반환한다. 루트('/')이면 null을 반환한다.
 */
export function getParentLinuxPath(linuxPath: string): string | null {
  const normalized = normalizeLinuxPath(linuxPath);
  if (normalized === '/') return null;
  const lastSlash = normalized.lastIndexOf('/');
  if (lastSlash <= 0) return '/';
  return normalized.slice(0, lastSlash);
}
