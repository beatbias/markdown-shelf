import fs from 'fs';
import path from 'path';

export interface ResolvedDataLocation {
  isPortable: boolean;
  dataDir: string;
  dbPath: string;
}

/**
 * electron-builder Portable 실행 시 주입되는 PORTABLE_EXECUTABLE_DIR 환경변수를 확인해
 * Portable 모드이면 실행파일 옆 data 폴더를, 설치 버전이면 OS userData 경로를 반환한다.
 */
export function resolveDataLocation(
  env: NodeJS.ProcessEnv,
  fallbackUserDataDir: string
): ResolvedDataLocation {
  const portableDir = env.PORTABLE_EXECUTABLE_DIR?.trim();
  if (portableDir) {
    const dataDir = path.join(path.resolve(portableDir), 'data');
    return {
      isPortable: true,
      dataDir,
      dbPath: path.join(dataDir, 'catalog.sqlite')
    };
  }

  const dataDir = path.resolve(fallbackUserDataDir);
  return {
    isPortable: false,
    dataDir,
    dbPath: path.join(dataDir, 'catalog.sqlite')
  };
}

export function ensureDataDirectory(dataDir: string): void {
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
}
