import path from 'path';
import { describe, expect, it } from 'vitest';
import { resolveDataLocation } from '../src/main/services/appDataPath';

describe('appDataPath', () => {
  it('PORTABLE_EXECUTABLE_DIR이 설정되면 실행파일 옆 data 폴더를 사용한다', () => {
    const portableDir = path.resolve('D:/Tools/MarkdownShelf');
    const res = resolveDataLocation(
      { PORTABLE_EXECUTABLE_DIR: portableDir },
      path.resolve('C:/Users/Test/AppData/Roaming/markdown-shelf')
    );

    expect(res.isPortable).toBe(true);
    expect(res.dataDir).toBe(path.join(portableDir, 'data'));
    expect(res.dbPath).toBe(path.join(portableDir, 'data', 'catalog.sqlite'));
  });

  it('PORTABLE_EXECUTABLE_DIR이 없으면 userData 경로를 사용한다', () => {
    const userData = path.resolve('C:/Users/Test/AppData/Roaming/markdown-shelf');
    const res = resolveDataLocation({}, userData);

    expect(res.isPortable).toBe(false);
    expect(res.dataDir).toBe(userData);
    expect(res.dbPath).toBe(path.join(userData, 'catalog.sqlite'));
  });
});
