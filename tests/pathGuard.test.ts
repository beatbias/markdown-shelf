import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  isPathWithinAnyRoot,
  isPathWithinRoot,
  isValidEntryName,
  resolveSafeAssetPath
} from '@shared/pathGuard';

describe('pathGuard', () => {
  const rootA = path.resolve('C:/workspace/docs');
  const rootB = path.resolve('C:/workspace/notes');

  it('루트 내부 및 루트 자체 경로를 허용한다', () => {
    expect(isPathWithinRoot(rootA, rootA)).toBe(true);
    expect(isPathWithinRoot(path.join(rootA, 'sub', 'guide.md'), rootA)).toBe(true);
  });

  it('유사 접두사 경로와 상위 이탈 경로를 차단한다', () => {
    expect(isPathWithinRoot(path.resolve('C:/workspace/docs-secret/a.md'), rootA)).toBe(false);
    expect(isPathWithinRoot(path.resolve(rootA, '..', 'other.md'), rootA)).toBe(false);
    expect(isPathWithinAnyRoot(path.resolve('C:/Windows/System32/cmd.exe'), [rootA, rootB])).toBe(
      false
    );
  });

  it('유효하지 않은 파일 및 폴더 이름을 거부한다', () => {
    expect(isValidEntryName('valid-file.md')).toBe(true);
    expect(isValidEntryName('한글 문서.md')).toBe(true);
    expect(isValidEntryName('')).toBe(false);
    expect(isValidEntryName('..')).toBe(false);
    expect(isValidEntryName('a/b.md')).toBe(false);
    expect(isValidEntryName('a\\b.md')).toBe(false);
    expect(isValidEntryName('bad:name?.md')).toBe(false);
  });

  it('문서 기준 상대경로 이미지를 허용 범위 내에서만 해석한다', () => {
    const docFile = path.join(rootA, 'guides', 'intro.md');
    const resolved = resolveSafeAssetPath(docFile, '../images/diagram.png', [rootA]);
    expect(resolved).toBe(path.join(rootA, 'images', 'diagram.png'));

    // 루트 외부 이탈 차단
    expect(resolveSafeAssetPath(docFile, '../../../secret.png', [rootA])).toBeNull();
    // 외부 URL은 로컬 리소스로 해석하지 않음
    expect(resolveSafeAssetPath(docFile, 'https://example.com/a.png', [rootA])).toBeNull();
    expect(resolveSafeAssetPath(docFile, 'javascript:alert(1)', [rootA])).toBeNull();
  });
});
