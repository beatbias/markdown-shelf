import fs from 'fs';
import path from 'path';
import type {
  CreateEntryRequest,
  DocumentContent,
  FileNode,
  MoveEntryRequest,
  RenameEntryRequest,
  Workspace,
  WorkspaceRefreshEvent
} from '@shared/types';
import {
  isMarkdownFilePath,
  isPathWithinAnyRoot,
  isPathWithinRoot,
  isValidEntryName,
  normalizeAbsolutePath,
  toComparablePath,
  toPosixRelativePath
} from '@shared/pathGuard';
import { isWslUncPath } from '@shared/wslPath';
import { CatalogStore } from './catalogStore';
import { parseMarkdownMetadata } from './frontmatterParser';

const IGNORED_DIRS = new Set([
  '.git',
  '.svn',
  '.hg',
  'node_modules',
  '.next',
  '.nuxt',
  'dist',
  'build',
  'out',
  '.markdown-shelf'
]);

export interface ShellBridge {
  trashItem(fullPath: string): Promise<void>;
  showItemInFolder(fullPath: string): void;
}

export interface AddWorkspaceOptions {
  backgroundScan?: boolean;
}

export class WorkspaceService {
  private readonly treeCache = new Map<string, FileNode[]>();
  private readonly refreshingWorkspaces = new Set<string>();
  private readonly scheduledRefreshes = new Map<string, NodeJS.Immediate>();
  private disposed = false;

  constructor(
    private readonly catalog: CatalogStore,
    private readonly shellBridge: ShellBridge,
    private readonly onRefreshEvent?: (event: WorkspaceRefreshEvent) => void
  ) {}

  dispose(): void {
    this.disposed = true;
    for (const handle of this.scheduledRefreshes.values()) {
      clearImmediate(handle);
    }
    this.scheduledRefreshes.clear();
  }

  listWorkspaces(): Workspace[] {
    return this.catalog.listWorkspaces();
  }

  getAllowedRoots(): string[] {
    return this.catalog.listWorkspaces().map((w) => w.rootPath);
  }

  addWorkspace(rootPath: string, options?: AddWorkspaceOptions): Workspace {
    const normalized = normalizeAbsolutePath(rootPath);
    if (!fs.existsSync(normalized) || !fs.statSync(normalized).isDirectory()) {
      throw new Error('유효한 디렉터리 경로가 아닙니다.');
    }
    const workspace = this.catalog.addWorkspace(normalized);
    if (options?.backgroundScan) {
      this.scheduleBackgroundRefresh(workspace.id);
    } else {
      this.rescanWorkspace(workspace.id);
    }
    return workspace;
  }

  removeWorkspace(workspaceId: string): void {
    this.treeCache.delete(workspaceId);
    this.catalog.removeWorkspace(workspaceId);
  }

  invalidateTreeCache(workspaceId: string): void {
    this.treeCache.delete(workspaceId);
  }

  private findWorkspaceForPath(targetPath: string): Workspace {
    const workspaces = this.catalog.listWorkspaces();
    for (const ws of workspaces) {
      if (isPathWithinRoot(targetPath, ws.rootPath)) {
        return ws;
      }
    }
    throw new Error('등록된 워크스페이스 범위를 벗어난 경로입니다.');
  }

  private requireWorkspace(workspaceId: string): Workspace {
    const ws = this.catalog.getWorkspaceById(workspaceId);
    if (!ws) {
      throw new Error('워크스페이스를 찾을 수 없습니다.');
    }
    return ws;
  }

  getWorkspaceTree(workspaceId: string): FileNode[] {
    const ws = this.requireWorkspace(workspaceId);
    const memCached = this.treeCache.get(ws.id);
    if (memCached) {
      return memCached;
    }

    const dbCachedTree = this.catalog.buildTreeFromCache(ws.id, ws.rootPath);
    if (dbCachedTree.length > 0) {
      this.treeCache.set(ws.id, dbCachedTree);
      this.scheduleBackgroundRefresh(ws.id);
      return dbCachedTree;
    }

    if (!fs.existsSync(ws.rootPath)) {
      return [];
    }
    const scanned = this.scanDirectoryTree(ws.id, ws.rootPath, ws.rootPath);
    this.treeCache.set(ws.id, scanned);
    return scanned;
  }

  scheduleBackgroundRefresh(workspaceId: string): void {
    if (
      this.disposed ||
      !this.catalog.isOpen() ||
      this.refreshingWorkspaces.has(workspaceId) ||
      this.scheduledRefreshes.has(workspaceId)
    ) {
      return;
    }
    const handle = setImmediate(() => {
      this.scheduledRefreshes.delete(workspaceId);
      if (this.disposed || !this.catalog.isOpen()) {
        return;
      }
      void this.refreshWorkspaceInBackground(workspaceId);
    });
    this.scheduledRefreshes.set(workspaceId, handle);
  }

  async refreshWorkspaceInBackground(workspaceId: string): Promise<boolean> {
    if (this.disposed || !this.catalog.isOpen() || this.refreshingWorkspaces.has(workspaceId)) {
      return false;
    }
    const ws = this.catalog.getWorkspaceById(workspaceId);
    if (!ws || !fs.existsSync(ws.rootPath)) {
      return false;
    }

    this.refreshingWorkspaces.add(workspaceId);
    this.onRefreshEvent?.({ workspaceId, status: 'scanning', changed: false });

    try {
      const fingerprints = this.catalog.getDocumentFingerprints(ws.id);
      const foundPaths = new Set<string>();
      let processedCount = 0;
      let catalogChanged = false;

      const walkAsync = async (currentDir: string): Promise<FileNode[]> => {
        let entries: fs.Dirent[];
        try {
          entries = await fs.promises.readdir(currentDir, { withFileTypes: true });
        } catch {
          return [];
        }

        const dirs: FileNode[] = [];
        const files: FileNode[] = [];

        for (const entry of entries) {
          if (entry.isDirectory()) {
            if (entry.name.startsWith('.') || IGNORED_DIRS.has(entry.name)) {
              continue;
            }
            const fullPath = normalizeAbsolutePath(path.join(currentDir, entry.name));
            const relPath = toPosixRelativePath(ws.rootPath, fullPath);
            const children = await walkAsync(fullPath);
            dirs.push({
              name: entry.name,
              path: fullPath,
              relativePath: relPath,
              workspaceId: ws.id,
              kind: 'directory',
              children
            });
          } else if (entry.isFile() && isMarkdownFilePath(entry.name)) {
            const fullPath = normalizeAbsolutePath(path.join(currentDir, entry.name));
            const comparable = toComparablePath(fullPath);
            foundPaths.add(comparable);

            try {
              const stat = await fs.promises.stat(fullPath);
              if (this.disposed || !this.catalog.isOpen()) {
                return [];
              }
              const cached = fingerprints.get(comparable);
              if (!cached || cached.mtimeMs !== stat.mtimeMs || cached.sizeBytes !== stat.size) {
                const raw = await fs.promises.readFile(fullPath, 'utf8');
                if (this.disposed || !this.catalog.isOpen()) {
                  return [];
                }
                this.catalog.upsertDocument(
                  ws.id,
                  ws.rootPath,
                  fullPath,
                  raw,
                  stat.mtimeMs,
                  stat.size,
                  false
                );
                catalogChanged = true;
              }
              files.push({
                name: entry.name,
                path: fullPath,
                relativePath: toPosixRelativePath(ws.rootPath, fullPath),
                workspaceId: ws.id,
                kind: 'file',
                mtimeMs: stat.mtimeMs,
                sizeBytes: stat.size
              });
            } catch {
              // 접근 권한 오류 또는 스캔 중 삭제된 파일 무시
            }

            processedCount += 1;
            if (processedCount % 40 === 0) {
              await new Promise<void>((resolve) => setImmediate(resolve));
            }
          }
        }

        dirs.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
        files.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
        return [...dirs, ...files];
      };

      const nextTree = await walkAsync(ws.rootPath);
      if (this.disposed || !this.catalog.isOpen()) {
        return false;
      }
      const pruned = this.catalog.pruneMissingDocuments(ws.id, foundPaths);
      if (catalogChanged) {
        this.catalog.flush();
      }

      const prevTreeJson = JSON.stringify(this.treeCache.get(ws.id) ?? null);
      const nextTreeJson = JSON.stringify(nextTree);
      const treeChanged = prevTreeJson !== nextTreeJson;
      this.treeCache.set(ws.id, nextTree);

      const changed = catalogChanged || pruned || treeChanged;
      this.onRefreshEvent?.({ workspaceId, status: 'idle', changed });
      return changed;
    } finally {
      this.refreshingWorkspaces.delete(workspaceId);
    }
  }

  private scanDirectoryTree(workspaceId: string, rootPath: string, currentDir: string): FileNode[] {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return [];
    }

    const dirs: FileNode[] = [];
    const files: FileNode[] = [];

    for (const entry of entries) {
      if (entry.name.startsWith('.') && entry.isDirectory()) {
        continue;
      }
      if (entry.isDirectory() && IGNORED_DIRS.has(entry.name)) {
        continue;
      }

      const fullPath = normalizeAbsolutePath(path.join(currentDir, entry.name));
      const relPath = toPosixRelativePath(rootPath, fullPath);

      if (entry.isDirectory()) {
        const children = this.scanDirectoryTree(workspaceId, rootPath, fullPath);
        dirs.push({
          name: entry.name,
          path: fullPath,
          relativePath: relPath,
          workspaceId,
          kind: 'directory',
          children
        });
      } else if (entry.isFile() && isMarkdownFilePath(entry.name)) {
        try {
          const stat = fs.statSync(fullPath);
          files.push({
            name: entry.name,
            path: fullPath,
            relativePath: relPath,
            workspaceId,
            kind: 'file',
            mtimeMs: stat.mtimeMs,
            sizeBytes: stat.size
          });
        } catch {
          // 스캔 중 삭제된 파일 무시
        }
      }
    }

    dirs.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    files.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    return [...dirs, ...files];
  }

  rescanWorkspace(workspaceId: string): void {
    const ws = this.requireWorkspace(workspaceId);
    if (!fs.existsSync(ws.rootPath)) {
      return;
    }

    const fingerprints = this.catalog.getDocumentFingerprints(ws.id);
    const foundPaths = new Set<string>();
    let catalogChanged = false;

    const walkAndIndex = (dir: string): FileNode[] => {
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return [];
      }

      const dirs: FileNode[] = [];
      const files: FileNode[] = [];

      for (const entry of entries) {
        if (entry.isDirectory()) {
          if (entry.name.startsWith('.') || IGNORED_DIRS.has(entry.name)) {
            continue;
          }
          const fullPath = normalizeAbsolutePath(path.join(dir, entry.name));
          const children = walkAndIndex(fullPath);
          dirs.push({
            name: entry.name,
            path: fullPath,
            relativePath: toPosixRelativePath(ws.rootPath, fullPath),
            workspaceId: ws.id,
            kind: 'directory',
            children
          });
        } else if (entry.isFile() && isMarkdownFilePath(entry.name)) {
          const fullPath = normalizeAbsolutePath(path.join(dir, entry.name));
          const comparable = toComparablePath(fullPath);
          foundPaths.add(comparable);
          try {
            const stat = fs.statSync(fullPath);
            const cached = fingerprints.get(comparable);
            if (!cached || cached.mtimeMs !== stat.mtimeMs || cached.sizeBytes !== stat.size) {
              const raw = fs.readFileSync(fullPath, 'utf8');
              this.catalog.upsertDocument(
                ws.id,
                ws.rootPath,
                fullPath,
                raw,
                stat.mtimeMs,
                stat.size,
                false
              );
              catalogChanged = true;
            }
            files.push({
              name: entry.name,
              path: fullPath,
              relativePath: toPosixRelativePath(ws.rootPath, fullPath),
              workspaceId: ws.id,
              kind: 'file',
              mtimeMs: stat.mtimeMs,
              sizeBytes: stat.size
            });
          } catch {
            // 읽기 권한 오류 등은 건너뜀
          }
        }
      }

      dirs.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
      files.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
      return [...dirs, ...files];
    };

    const nextTree = walkAndIndex(ws.rootPath);
    this.treeCache.set(ws.id, nextTree);
    this.catalog.pruneMissingDocuments(ws.id, foundPaths);
    if (catalogChanged) {
      this.catalog.flush();
    }
  }

  indexSingleFile(workspaceId: string, filePath: string): void {
    if (!isMarkdownFilePath(filePath)) {
      return;
    }
    const ws = this.requireWorkspace(workspaceId);
    if (!isPathWithinRoot(filePath, ws.rootPath)) {
      return;
    }
    if (!fs.existsSync(filePath)) {
      this.catalog.removeDocumentByPath(filePath);
      return;
    }
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) {
      return;
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    this.catalog.upsertDocument(ws.id, ws.rootPath, filePath, raw, stat.mtimeMs, stat.size, true);
  }

  readDocument(filePath: string): DocumentContent {
    const normalized = normalizeAbsolutePath(filePath);
    const ws = this.findWorkspaceForPath(normalized);
    if (!isMarkdownFilePath(normalized)) {
      throw new Error('Markdown(.md, .markdown) 파일만 열 수 있습니다.');
    }
    if (!fs.existsSync(normalized)) {
      throw new Error('파일을 찾을 수 없습니다.');
    }

    const stat = fs.statSync(normalized);
    const rawContent = fs.readFileSync(normalized, 'utf8');
    const parsed = parseMarkdownMetadata(rawContent, normalized);
    const metadata = this.catalog.upsertDocument(
      ws.id,
      ws.rootPath,
      normalized,
      rawContent,
      stat.mtimeMs,
      stat.size,
      true
    );

    return {
      filePath: normalized,
      workspaceId: ws.id,
      rawContent,
      bodyContent: parsed.bodyContent,
      frontmatter: parsed.frontmatter,
      mtimeMs: stat.mtimeMs,
      metadata
    };
  }

  saveDocument(filePath: string, content: string): DocumentContent {
    const normalized = normalizeAbsolutePath(filePath);
    this.findWorkspaceForPath(normalized);
    if (!isMarkdownFilePath(normalized)) {
      throw new Error('Markdown(.md, .markdown) 파일만 저장할 수 있습니다.');
    }
    fs.writeFileSync(normalized, content, 'utf8');
    return this.readDocument(normalized);
  }

  createEntry(req: CreateEntryRequest): string {
    const ws = this.requireWorkspace(req.workspaceId);
    const parentDir = normalizeAbsolutePath(req.parentDir);
    if (!isPathWithinRoot(parentDir, ws.rootPath)) {
      throw new Error('워크스페이스 범위를 벗어난 경로입니다.');
    }
    if (!isValidEntryName(req.name)) {
      throw new Error('유효하지 않은 파일 또는 폴더 이름입니다.');
    }

    let finalName = req.name.trim();
    if (req.kind === 'file' && !isMarkdownFilePath(finalName)) {
      finalName = `${finalName}.md`;
    }

    const targetPath = normalizeAbsolutePath(path.join(parentDir, finalName));
    if (!isPathWithinRoot(targetPath, ws.rootPath)) {
      throw new Error('생성 대상 경로가 워크스페이스 범위를 벗어났습니다.');
    }
    if (fs.existsSync(targetPath)) {
      throw new Error('동일한 이름의 파일 또는 폴더가 이미 존재합니다.');
    }

    if (req.kind === 'directory') {
      fs.mkdirSync(targetPath, { recursive: true });
    } else {
      const baseTitle = path.basename(finalName, path.extname(finalName));
      const initial = req.initialContent ?? `# ${baseTitle}\n\n`;
      fs.writeFileSync(targetPath, initial, 'utf8');
      this.indexSingleFile(ws.id, targetPath);
    }

    this.invalidateTreeCache(ws.id);
    return targetPath;
  }

  renameEntry(req: RenameEntryRequest): string {
    const ws = this.requireWorkspace(req.workspaceId);
    const oldPath = normalizeAbsolutePath(req.oldPath);
    if (!isPathWithinRoot(oldPath, ws.rootPath) || toComparablePath(oldPath) === toComparablePath(ws.rootPath)) {
      throw new Error('워크스페이스 루트 또는 범위 외 경로는 이름을 변경할 수 없습니다.');
    }
    if (!isValidEntryName(req.newName)) {
      throw new Error('유효하지 않은 이름입니다.');
    }
    if (!fs.existsSync(oldPath)) {
      throw new Error('대상 항목이 존재하지 않습니다.');
    }

    const isDir = fs.statSync(oldPath).isDirectory();
    let finalName = req.newName.trim();
    if (!isDir && !isMarkdownFilePath(finalName)) {
      finalName = `${finalName}.md`;
    }

    const newPath = normalizeAbsolutePath(path.join(path.dirname(oldPath), finalName));
    if (!isPathWithinRoot(newPath, ws.rootPath)) {
      throw new Error('변경 대상 경로가 워크스페이스 범위를 벗어났습니다.');
    }
    const isSameEntryIgnoreCase =
      oldPath.toLowerCase() === newPath.toLowerCase() &&
      fs.existsSync(newPath) &&
      (() => {
        try {
          const oldStat = fs.statSync(oldPath);
          const newStat = fs.statSync(newPath);
          return oldStat.dev === newStat.dev && oldStat.ino === newStat.ino;
        } catch {
          return false;
        }
      })();
    if (
      toComparablePath(oldPath) !== toComparablePath(newPath) &&
      !isSameEntryIgnoreCase &&
      fs.existsSync(newPath)
    ) {
      throw new Error('동일한 이름의 항목이 이미 존재합니다.');
    }

    fs.renameSync(oldPath, newPath);
    if (isDir) {
      this.catalog.updateDirectoryPrefix(ws.rootPath, oldPath, newPath);
    } else {
      this.catalog.updateDocumentPath(ws.rootPath, oldPath, newPath);
    }
    this.invalidateTreeCache(ws.id);
    return newPath;
  }

  moveEntry(req: MoveEntryRequest): string {
    const ws = this.requireWorkspace(req.workspaceId);
    const sourcePath = normalizeAbsolutePath(req.sourcePath);
    const targetDir = normalizeAbsolutePath(req.targetDir);

    if (!isPathWithinRoot(sourcePath, ws.rootPath) || !isPathWithinRoot(targetDir, ws.rootPath)) {
      throw new Error('워크스페이스 범위를 벗어난 이동 요청입니다.');
    }
    if (!fs.existsSync(sourcePath) || !fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
      throw new Error('원본 또는 대상 폴더가 유효하지 않습니다.');
    }

    const isDir = fs.statSync(sourcePath).isDirectory();
    if (isDir && isPathWithinRoot(targetDir, sourcePath)) {
      throw new Error('폴더를 자기 자신 또는 하위 폴더로 이동할 수 없습니다.');
    }

    const destPath = normalizeAbsolutePath(path.join(targetDir, path.basename(sourcePath)));
    if (toComparablePath(sourcePath) === toComparablePath(destPath)) {
      return sourcePath;
    }
    if (fs.existsSync(destPath)) {
      throw new Error('대상 폴더에 동일한 이름의 항목이 이미 존재합니다.');
    }

    fs.renameSync(sourcePath, destPath);
    if (isDir) {
      this.catalog.updateDirectoryPrefix(ws.rootPath, sourcePath, destPath);
    } else {
      this.catalog.updateDocumentPath(ws.rootPath, sourcePath, destPath);
    }
    this.invalidateTreeCache(ws.id);
    return destPath;
  }

  async trashEntry(workspaceId: string, targetPath: string): Promise<void> {
    const ws = this.requireWorkspace(workspaceId);
    const normalized = normalizeAbsolutePath(targetPath);
    if (isWslUncPath(ws.rootPath) || isWslUncPath(normalized)) {
      throw new Error(
        'WSL 워크스페이스에서는 데이터 보호를 위해 파일·폴더 삭제가 차단되어 있습니다. WSL 터미널에서 직접 삭제하십시오.'
      );
    }
    if (
      !isPathWithinRoot(normalized, ws.rootPath) ||
      toComparablePath(normalized) === toComparablePath(ws.rootPath)
    ) {
      throw new Error('삭제할 수 없는 경로입니다.');
    }
    if (!fs.existsSync(normalized)) {
      return;
    }

    const isDir = fs.statSync(normalized).isDirectory();
    await this.shellBridge.trashItem(normalized);
    if (isDir) {
      this.rescanWorkspace(ws.id);
    } else {
      this.catalog.removeDocumentByPath(normalized);
      this.invalidateTreeCache(ws.id);
    }
  }

  revealInExplorer(targetPath: string): void {
    const normalized = normalizeAbsolutePath(targetPath);
    if (!isPathWithinAnyRoot(normalized, this.getAllowedRoots())) {
      throw new Error('등록된 워크스페이스 범위를 벗어난 경로입니다.');
    }
    this.shellBridge.showItemInFolder(normalized);
  }
}
