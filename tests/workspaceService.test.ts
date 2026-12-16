import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CatalogStore } from '../src/main/services/catalogStore';
import { WorkspaceService } from '../src/main/services/workspaceService';

describe('WorkspaceService', () => {
  let tempDir: string;
  let wsDir: string;
  let store: CatalogStore;
  let service: WorkspaceService;
  const trashedPaths: string[] = [];

  beforeEach(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'markdown-shelf-ws-'));
    wsDir = path.join(tempDir, 'vault');
    fs.mkdirSync(wsDir, { recursive: true });
    trashedPaths.length = 0;

    store = new CatalogStore(path.join(tempDir, 'catalog.sqlite'));
    await store.init();
    service = new WorkspaceService(store, {
      trashItem: async (fullPath) => {
        trashedPaths.push(fullPath);
        fs.rmSync(fullPath, { recursive: true, force: true });
      },
      showItemInFolder: () => undefined
    });
  });

  afterEach(() => {
    service.dispose();
    store.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('파일·폴더 생성, 읽기, 저장, 이름 변경, 이동, 휴지통 삭제를 처리하고 경로 이탈을 차단한다', async () => {
    const ws = service.addWorkspace(wsDir);

    const subDir = service.createEntry({
      workspaceId: ws.id,
      parentDir: wsDir,
      name: 'specs',
      kind: 'directory'
    });
    const createdFile = service.createEntry({
      workspaceId: ws.id,
      parentDir: wsDir,
      name: 'overview',
      kind: 'file'
    });
    expect(createdFile.endsWith('overview.md')).toBe(true);

    const saved = service.saveDocument(createdFile, '# 개정 개요\n\n본문 내용');
    expect(saved.metadata.title).toBe('개정 개요');

    const renamedFile = service.renameEntry({
      workspaceId: ws.id,
      oldPath: createdFile,
      newName: 'architecture'
    });
    expect(renamedFile.endsWith('architecture.md')).toBe(true);
    expect(store.getDocumentByPath(renamedFile)?.title).toBe('개정 개요');

    const caseRenamedFile = service.renameEntry({
      workspaceId: ws.id,
      oldPath: renamedFile,
      newName: 'Architecture'
    });
    expect(caseRenamedFile.endsWith('Architecture.md')).toBe(true);

    const movedFile = service.moveEntry({
      workspaceId: ws.id,
      sourcePath: caseRenamedFile,
      targetDir: subDir
    });
    expect(movedFile).toBe(path.join(subDir, 'Architecture.md'));
    expect(store.getDocumentByPath(movedFile)?.relativePath).toBe('specs/Architecture.md');

    const tree = service.getWorkspaceTree(ws.id);
    expect(tree).toHaveLength(1);
    expect(tree[0].name).toBe('specs');
    expect(tree[0].children?.[0].name).toBe('Architecture.md');

    // 워크스페이스 외부 경로 접근 차단
    expect(() => service.readDocument(path.join(tempDir, 'outside.md'))).toThrow();

    await service.trashEntry(ws.id, movedFile);
    expect(trashedPaths).toContain(movedFile);
    expect(store.getDocumentByPath(movedFile)).toBeNull();
  });

  it('초기 스캔 후 캐시를 사용하고 백그라운드 증분 리프레시로 변경분만 반영한다', async () => {
    const file1 = path.join(wsDir, 'a.md');
    fs.writeFileSync(file1, '# 문서 A\n초기 내용', 'utf8');

    const ws = service.addWorkspace(wsDir);
    const firstChanged = await service.refreshWorkspaceInBackground(ws.id);
    expect(firstChanged).toBe(false);

    // 외부에서 새 파일 추가 후 백그라운드 리프레시
    const file2 = path.join(wsDir, 'b.md');
    fs.writeFileSync(file2, '# 문서 B\n추가 내용', 'utf8');
    const secondChanged = await service.refreshWorkspaceInBackground(ws.id);
    expect(secondChanged).toBe(true);
    expect(store.getDocumentByPath(file2)?.title).toBe('문서 B');

    const tree = service.getWorkspaceTree(ws.id);
    expect(tree.map((n) => n.name)).toEqual(['a.md', 'b.md']);
  });

  it('WSL 워크스페이스 경로에서는 파일·폴더 삭제(trashEntry)를 강제 차단한다', async () => {
    const wslRoot = '\\\\wsl.localhost\\Ubuntu\\home\\lotte\\docs';
    const wslWs = store.addWorkspace(wslRoot);

    await expect(
      service.trashEntry(wslWs.id, '\\\\wsl.localhost\\Ubuntu\\home\\lotte\\docs\\note.md')
    ).rejects.toThrow(/삭제가 차단되어 있습니다/);
    expect(trashedPaths).toHaveLength(0);
  });
});
