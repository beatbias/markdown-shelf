import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import type { WslDirectoryListResult, WslDistroInfo, WslHomeInfo } from '@shared/types';
import {
  buildWslUncPath,
  getParentLinuxPath,
  isValidWslDistroName,
  isWslUncPath,
  normalizeLinuxPath,
  parseWslUncPath,
  type WslUncHost
} from '@shared/wslPath';

const execFileAsync = promisify(execFile);
const WSL_CMD_TIMEOUT_MS = 12_000;

export interface WslCommandRunner {
  run(args: string[], timeoutMs?: number): Promise<Buffer>;
}

const defaultWslRunner: WslCommandRunner = {
  async run(args: string[], timeoutMs = WSL_CMD_TIMEOUT_MS): Promise<Buffer> {
    const result = await execFileAsync('wsl.exe', args, {
      encoding: 'buffer',
      timeout: timeoutMs,
      windowsHide: true,
      maxBuffer: 1024 * 1024
    });
    return Buffer.isBuffer(result.stdout)
      ? result.stdout
      : Buffer.from(String(result.stdout), 'utf8');
  }
};

/**
 * Windows wsl.exe는 명령에 따라 UTF-16LE(NUL 바이트 포함) 또는 UTF-8 출력을 반환한다.
 */
export function decodeWslOutput(buffer: Buffer): string {
  if (buffer.length === 0) return '';
  let hasNullByte = false;
  const sampleLen = Math.min(buffer.length, 256);
  for (let i = 0; i < sampleLen; i += 1) {
    if (buffer[i] === 0) {
      hasNullByte = true;
      break;
    }
  }
  const decoded = hasNullByte ? buffer.toString('utf16le') : buffer.toString('utf8');
  return decoded.replace(/^\uFEFF/, '').replace(/\0/g, '');
}

/**
 * `wsl.exe -l -v` 출력을 배포판 목록으로 파싱한다.
 */
export function parseWslVerboseList(rawText: string): WslDistroInfo[] {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  if (lines.length === 0) {
    return [];
  }

  const distros: WslDistroInfo[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    // 첫 줄 헤더(NAME STATE VERSION 또는 로캘별 헤더) 건너뜀
    if (i === 0 && /NAME\s+STATE\s+VERSION/i.test(line)) {
      continue;
    }
    const isDefault = /^\s*\*/.test(line);
    const cleaned = line.replace(/^\s*\*?\s*/, '').trim();
    const parts = cleaned.split(/\s{2,}/).filter(Boolean);
    if (parts.length === 0) continue;

    const name = parts[0].trim();
    if (!isValidWslDistroName(name)) continue;

    const state = parts[1]?.trim() || 'Unknown';
    const version = parts[2]?.trim() || '2';
    distros.push({ name, state, version, isDefault });
  }

  // 기본 배포판 및 일반 Linux 배포판을 상단, docker-desktop 내부 배포판을 하단으로 정렬
  const isInternalDistro = (name: string): boolean => /^docker-desktop/i.test(name);
  distros.sort((a, b) => {
    const internalDiff = Number(isInternalDistro(a.name)) - Number(isInternalDistro(b.name));
    if (internalDiff !== 0) return internalDiff;
    const defaultDiff = Number(b.isDefault) - Number(a.isDefault);
    if (defaultDiff !== 0) return defaultDiff;
    return a.name.localeCompare(b.name);
  });

  return distros;
}

export function parseWslQuietList(rawText: string): WslDistroInfo[] {
  const names = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => isValidWslDistroName(l));

  return names.map((name, idx) => ({
    name,
    state: 'Unknown',
    version: '2',
    isDefault: idx === 0
  }));
}

export class WslService {
  private readonly hostCache = new Map<string, WslUncHost>();

  constructor(private readonly runner: WslCommandRunner = defaultWslRunner) {}

  async listDistros(): Promise<WslDistroInfo[]> {
    if (process.platform !== 'win32') {
      return [];
    }

    try {
      const buf = await this.runner.run(['-l', '-v']);
      const parsed = parseWslVerboseList(decodeWslOutput(buf));
      if (parsed.length > 0) {
        return parsed;
      }
    } catch {
      // -l -v 실패 시 -l -q 폴백 시도
    }

    try {
      const buf = await this.runner.run(['-l', '-q']);
      return parseWslQuietList(decodeWslOutput(buf));
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      throw new Error(
        `WSL 배포판 목록을 조회하지 못했습니다. Windows에 WSL이 설치되어 있는지 확인하십시오. (${detail})`
      );
    }
  }

  private pickAccessibleUncHost(distro: string, linuxPath: string): { host: WslUncHost; uncPath: string; accessible: boolean } {
    const cached = this.hostCache.get(distro);
    const candidates: WslUncHost[] = cached
      ? [cached, cached === 'wsl.localhost' ? 'wsl$' : 'wsl.localhost']
      : ['wsl.localhost', 'wsl$'];

    for (const host of candidates) {
      const unc = buildWslUncPath(distro, linuxPath, host);
      try {
        if (fs.existsSync(unc)) {
          this.hostCache.set(distro, host);
          return { host, uncPath: unc, accessible: true };
        }
      } catch {
        // 다음 후보 호스트 시도
      }
    }

    const fallbackHost: WslUncHost = cached ?? 'wsl.localhost';
    return {
      host: fallbackHost,
      uncPath: buildWslUncPath(distro, linuxPath, fallbackHost),
      accessible: false
    };
  }

  async resolveHome(distro: string): Promise<WslHomeInfo> {
    if (!isValidWslDistroName(distro)) {
      throw new Error(`유효하지 않은 WSL 배포판 이름입니다: ${distro}`);
    }

    let linuxHome = '/';
    try {
      const buf = await this.runner.run(['-d', distro, '--', 'sh', '-lc', 'printf %s "$HOME"']);
      const rawHome = decodeWslOutput(buf).trim();
      if (rawHome.startsWith('/')) {
        linuxHome = normalizeLinuxPath(rawHome);
      }
    } catch {
      // 배포판에서 $HOME 조회 실패 시 /home 기본값으로 폴백 시도
      linuxHome = '/home';
    }

    const resolved = this.pickAccessibleUncHost(distro, linuxHome);
    return {
      distro,
      linuxHome,
      uncHome: resolved.uncPath,
      accessible: resolved.accessible
    };
  }

  async resolveTargetPath(
    distro: string,
    rawInputPath: string
  ): Promise<{ distro: string; linuxPath: string; uncPath: string }> {
    const trimmed = rawInputPath.trim();
    if (isWslUncPath(trimmed)) {
      const parsed = parseWslUncPath(trimmed);
      if (!parsed) {
        throw new Error('유효하지 않은 WSL UNC 경로입니다.');
      }
      return {
        distro: parsed.distro,
        linuxPath: parsed.linuxPath,
        uncPath: buildWslUncPath(parsed.distro, parsed.linuxPath, parsed.host)
      };
    }

    if (!isValidWslDistroName(distro)) {
      throw new Error('WSL 배포판을 먼저 선택하십시오.');
    }

    const homeInfo = await this.resolveHome(distro);
    const linuxPath = normalizeLinuxPath(trimmed || homeInfo.linuxHome, homeInfo.linuxHome);
    const resolved = this.pickAccessibleUncHost(distro, linuxPath);
    return {
      distro,
      linuxPath,
      uncPath: resolved.uncPath
    };
  }

  async listSubdirectories(
    distro: string,
    rawPath: string,
    includeHidden = false
  ): Promise<WslDirectoryListResult> {
    const target = await this.resolveTargetPath(distro, rawPath);
    if (!fs.existsSync(target.uncPath)) {
      throw new Error(
        `WSL 경로에 접근할 수 없습니다: ${target.uncPath} (배포판이 실행 중인지 확인하십시오.)`
      );
    }

    const stat = fs.statSync(target.uncPath);
    if (!stat.isDirectory()) {
      throw new Error(`디렉터리가 아닙니다: ${target.linuxPath}`);
    }

    const entries = fs.readdirSync(target.uncPath, { withFileTypes: true });
    const host = parseWslUncPath(target.uncPath)?.host ?? 'wsl.localhost';
    const subdirectories: WslDirectoryListResult['subdirectories'] = [];

    for (const entry of entries) {
      if (!includeHidden && entry.name.startsWith('.')) {
        continue;
      }
      let isDir = entry.isDirectory();
      if (!isDir && entry.isSymbolicLink()) {
        try {
          isDir = fs.statSync(path.join(target.uncPath, entry.name)).isDirectory();
        } catch {
          isDir = false;
        }
      }
      if (!isDir) continue;

      const childLinux =
        target.linuxPath === '/' ? `/${entry.name}` : `${target.linuxPath}/${entry.name}`;
      subdirectories.push({
        name: entry.name,
        linuxPath: childLinux,
        uncPath: buildWslUncPath(target.distro, childLinux, host)
      });
    }

    subdirectories.sort((a, b) => a.name.localeCompare(b.name, 'ko'));

    return {
      distro: target.distro,
      linuxPath: target.linuxPath,
      uncPath: target.uncPath,
      parentLinuxPath: getParentLinuxPath(target.linuxPath),
      subdirectories
    };
  }
}
