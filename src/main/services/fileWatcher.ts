import chokidar, { type FSWatcher } from 'chokidar';
import type { FileWatchEvent, Workspace } from '@shared/types';
import { isMarkdownFilePath, normalizeAbsolutePath } from '@shared/pathGuard';
import { isWslUncPath } from '@shared/wslPath';
import { WorkspaceService } from './workspaceService';
import { CatalogStore } from './catalogStore';

export class FileWatcherManager {
  private readonly watchers = new Map<string, FSWatcher>();

  constructor(
    private readonly workspaceService: WorkspaceService,
    private readonly catalog: CatalogStore,
    private readonly onEvent: (event: FileWatchEvent) => void
  ) {}

  syncWorkspaces(workspaces: readonly Workspace[]): void {
    const activeIds = new Set(workspaces.map((w) => w.id));

    for (const [id, watcher] of this.watchers.entries()) {
      if (!activeIds.has(id)) {
        void watcher.close();
        this.watchers.delete(id);
      }
    }

    for (const ws of workspaces) {
      if (!this.watchers.has(ws.id)) {
        this.watchWorkspace(ws);
      }
    }
  }

  watchWorkspace(workspace: Workspace): void {
    if (this.watchers.has(workspace.id)) {
      return;
    }

    const isWsl = isWslUncPath(workspace.rootPath);
    const watcher = chokidar.watch(workspace.rootPath, {
      ignored: /(^|[/\\])(\.[^/\\]+|node_modules|dist|build|out)/,
      persistent: true,
      ignoreInitial: true,
      usePolling: isWsl,
      interval: isWsl ? 1800 : undefined,
      binaryInterval: isWsl ? 3000 : undefined,
      depth: isWsl ? 12 : undefined,
      awaitWriteFinish: {
        stabilityThreshold: 250,
        pollInterval: 80
      }
    });

    const emit = (kind: FileWatchEvent['kind'], rawPath: string): void => {
      const normalized = normalizeAbsolutePath(rawPath);
      if ((kind === 'add' || kind === 'change' || kind === 'unlink') && !isMarkdownFilePath(normalized)) {
        return;
      }
      if (kind === 'add' || kind === 'change') {
        this.workspaceService.indexSingleFile(workspace.id, normalized);
        if (kind === 'add') {
          this.workspaceService.invalidateTreeCache(workspace.id);
        }
      } else if (kind === 'unlink') {
        this.catalog.removeDocumentByPath(normalized);
        this.workspaceService.invalidateTreeCache(workspace.id);
      } else if (kind === 'addDir') {
        this.workspaceService.invalidateTreeCache(workspace.id);
      } else if (kind === 'unlinkDir') {
        this.workspaceService.invalidateTreeCache(workspace.id);
        this.workspaceService.scheduleBackgroundRefresh(workspace.id);
      }

      this.onEvent({
        workspaceId: workspace.id,
        kind,
        filePath: normalized
      });
    };

    watcher.on('add', (p) => emit('add', p));
    watcher.on('change', (p) => emit('change', p));
    watcher.on('unlink', (p) => emit('unlink', p));
    watcher.on('addDir', (p) => emit('addDir', p));
    watcher.on('unlinkDir', (p) => emit('unlinkDir', p));
    watcher.on('error', () => {
      // WSL 배포판 중지 또는 네트워크 경로 일시 단절 시 메인 프로세스 예외 종료 방지
    });

    this.watchers.set(workspace.id, watcher);
  }

  unwatchWorkspace(workspaceId: string): void {
    const watcher = this.watchers.get(workspaceId);
    if (watcher) {
      void watcher.close();
      this.watchers.delete(workspaceId);
    }
  }

  async closeAll(): Promise<void> {
    const tasks: Promise<void>[] = [];
    for (const watcher of this.watchers.values()) {
      tasks.push(watcher.close());
    }
    this.watchers.clear();
    await Promise.all(tasks);
  }
}
