import path from 'path';
import { isWslUncPath } from './wslPath';

const IS_WINDOWS = process.platform === 'win32';

/**
 * 경로를 OS 표준 절대 경로로 정규화한다.
 * WSL UNC 경로(\\wsl.localhost\... 등)는 비-Windows 환경에서도 상대 경로로 변질되지 않도록 보존한다.
 */
export function normalizeAbsolutePath(targetPath: string): string {
  if (isWslUncPath(targetPath)) {
    return path.win32.normalize(targetPath.trim().replace(/\//g, '\\'));
  }
  const resolved = path.resolve(targetPath);
  return IS_WINDOWS ? resolved.replace(/\//g, '\\') : resolved;
}

/**
 * 비교용 정규화 키를 생성한다. Windows 및 WSL UNC 경로의 대소문자 비구분 특성을 반영한다.
 */
export function toComparablePath(targetPath: string): string {
  const normalized = normalizeAbsolutePath(targetPath);
  return IS_WINDOWS || isWslUncPath(normalized) ? normalized.toLowerCase() : normalized;
}

/**
 * 대상 경로가 지정된 루트 디렉터리와 같거나 그 하위에 있는지 검증한다.
 */
export function isPathWithinRoot(targetPath: string, rootPath: string): boolean {
  if (!targetPath || !rootPath) {
    return false;
  }
  const normalizedTarget = toComparablePath(targetPath);
  const normalizedRoot = toComparablePath(rootPath);

  const pathImpl =
    IS_WINDOWS || isWslUncPath(normalizedTarget) || isWslUncPath(normalizedRoot)
      ? path.win32
      : path;
  const relative = pathImpl.relative(normalizedRoot, normalizedTarget);
  if (relative === '') {
    return true;
  }
  return !relative.startsWith('..') && !pathImpl.isAbsolute(relative);
}

/**
 * 대상 경로가 등록된 워크스페이스 루트 목록 중 하나에 속하는지 검증한다.
 */
export function isPathWithinAnyRoot(targetPath: string, allowedRoots: readonly string[]): boolean {
  return allowedRoots.some((root) => isPathWithinRoot(targetPath, root));
}

/**
 * 파일·폴더 이름에 경로 구분자, 상대 이동, Windows 금지 문자가 포함되지 않았는지 검증한다.
 */
export function isValidEntryName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed || trimmed === '.' || trimmed === '..') {
    return false;
  }
  if (/[<>:"/\\|?*]/.test(trimmed)) {
    return false;
  }
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed.charCodeAt(i) < 32) {
      return false;
    }
  }
  return true;
}

/**
 * 마크다운 문서 내부의 로컬 이미지/첨부 상대경로를 안전하게 해석한다.
 * 허용된 워크스페이스 루트를 벗어나면 null을 반환한다.
 */
export function resolveSafeAssetPath(
  docFilePath: string,
  assetRef: string,
  allowedRoots: readonly string[]
): string | null {
  if (!docFilePath || !assetRef) {
    return null;
  }
  const trimmed = assetRef.trim();
  if (/^(https?:|data:|mailto:|javascript:|#)/i.test(trimmed)) {
    return null;
  }
  const cleanRef = trimmed.split('#')[0].split('?')[0];
  let decodedRef = cleanRef;
  try {
    decodedRef = decodeURIComponent(cleanRef);
  } catch {
    return null;
  }

  const baseDir = path.dirname(normalizeAbsolutePath(docFilePath));
  const candidate = path.isAbsolute(decodedRef)
    ? normalizeAbsolutePath(decodedRef)
    : normalizeAbsolutePath(path.resolve(baseDir, decodedRef));

  if (!isPathWithinAnyRoot(candidate, allowedRoots)) {
    return null;
  }
  return candidate;
}

export function isMarkdownFilePath(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase();
  return ext === '.md' || ext === '.markdown';
}

export function toPosixRelativePath(rootPath: string, targetPath: string): string {
  const rel = path.relative(normalizeAbsolutePath(rootPath), normalizeAbsolutePath(targetPath));
  return rel.replace(/\\/g, '/');
}
