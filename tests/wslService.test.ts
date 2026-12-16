import { describe, expect, it } from 'vitest';
import {
  buildWslUncPath,
  getParentLinuxPath,
  isValidWslDistroName,
  isWslUncPath,
  normalizeLinuxPath,
  parseWslUncPath
} from '../src/shared/wslPath';
import {
  decodeWslOutput,
  parseWslQuietList,
  parseWslVerboseList,
  WslService
} from '../src/main/services/wslService';

describe('wslPath & WslService', () => {
  it('WSL UNC 경로 판별·생성·파싱 및 Linux 경로 정규화를 수행한다', () => {
    expect(isWslUncPath('\\\\wsl.localhost\\Ubuntu\\home\\lotte')).toBe(true);
    expect(isWslUncPath('\\\\wsl$\\Ubuntu-22.04\\home\\user')).toBe(true);
    expect(isWslUncPath('C:\\develop\\docs')).toBe(false);

    expect(isValidWslDistroName('Ubuntu-24.04')).toBe(true);
    expect(isValidWslDistroName('Ubuntu; rm -rf /')).toBe(false);

    expect(normalizeLinuxPath('~/docs/guide', '/home/lotte')).toBe('/home/lotte/docs/guide');
    expect(normalizeLinuxPath('/home/lotte/docs/../notes', '/home/lotte')).toBe('/home/lotte/notes');
    expect(getParentLinuxPath('/home/lotte/docs')).toBe('/home/lotte');
    expect(getParentLinuxPath('/home')).toBe('/');
    expect(getParentLinuxPath('/')).toBeNull();

    const unc = buildWslUncPath('Ubuntu', '/home/lotte/docs');
    expect(unc).toBe('\\\\wsl.localhost\\Ubuntu\\home\\lotte\\docs');
    expect(parseWslUncPath(unc)).toEqual({
      host: 'wsl.localhost',
      distro: 'Ubuntu',
      linuxPath: '/home/lotte/docs'
    });
  });

  it('UTF-16LE wsl.exe -l -v 출력을 디코딩하고 docker-desktop을 하단으로 정렬한다', () => {
    const sample = [
      '  NAME                   STATE           VERSION',
      '  docker-desktop-data    Stopped         2',
      '* Ubuntu-24.04           Running         2',
      '  Debian                 Stopped         2'
    ].join('\r\n');
    const utf16Buf = Buffer.from(`\uFEFF${sample}`, 'utf16le');

    const decoded = decodeWslOutput(utf16Buf);
    const list = parseWslVerboseList(decoded);

    expect(list.map((d) => d.name)).toEqual(['Ubuntu-24.04', 'Debian', 'docker-desktop-data']);
    expect(list[0]).toMatchObject({ name: 'Ubuntu-24.04', state: 'Running', isDefault: true });
    expect(parseWslQuietList('Ubuntu\r\nDebian\r\n').map((d) => d.name)).toEqual([
      'Ubuntu',
      'Debian'
    ]);
  });

  it('WslService.listDistros와 resolveHome이 목 runner 출력을 올바르게 처리한다', async () => {
    const service = new WslService({
      async run(args: string[]): Promise<Buffer> {
        if (args[0] === '-l') {
          return Buffer.from(
            '  NAME      STATE     VERSION\r\n* Ubuntu    Running   2\r\n',
            'utf16le'
          );
        }
        return Buffer.from('/home/lotte', 'utf8');
      }
    });

    const distros = await service.listDistros();
    if (process.platform === 'win32') {
      expect(distros).toHaveLength(1);
      expect(distros[0].name).toBe('Ubuntu');
    }

    const home = await service.resolveHome('Ubuntu');
    expect(home.linuxHome).toBe('/home/lotte');
    expect(home.uncHome).toBe('\\\\wsl.localhost\\Ubuntu\\home\\lotte');
    await expect(service.resolveHome('bad distro!')).rejects.toThrow(/유효하지 않은 WSL 배포판/);
  });
});
