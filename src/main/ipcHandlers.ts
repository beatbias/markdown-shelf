import { dialog, ipcMain, shell, type BrowserWindow } from 'electron';
import { IPC_CHANNELS } from '@shared/ipcContract';
import type {
  AppRuntimeInfo,
  CreateBookmarkRequest,
  CreateEntryRequest,
  ExportOptions,
  GeminiAskRequest,
  MoveEntryRequest,
  RenameEntryRequest,
  SearchFilter,
  UpdateBookmarkRequest,
  UpdateSettingsRequest
} from '@shared/types';
import { CatalogStore } from './services/catalogStore';
import { WorkspaceService } from './services/workspaceService';
import { FileWatcherManager } from './services/fileWatcher';
import { ExportOrchestrator } from './exporters/exportOrchestrator';
import { SettingsService } from './services/settingsService';
import { GeminiService } from './services/geminiService';
import { WslService } from './services/wslService';
import { WindowChromeService } from './services/windowChromeService';

export interface IpcDependencies {
  getMainWindow: () => BrowserWindow | null;
  runtimeInfo: AppRuntimeInfo;
  catalog: CatalogStore;
  workspaceService: WorkspaceService;
  watcherManager: FileWatcherManager;
  exportOrchestrator: ExportOrchestrator;
  settingsService: SettingsService;
  geminiService: GeminiService;
  wslService: WslService;
  windowChromeService: WindowChromeService;
}

export function registerIpcHandlers(deps: IpcDependencies): void {
  const {
    getMainWindow,
    runtimeInfo,
    catalog,
    workspaceService,
    watcherManager,
    exportOrchestrator,
    settingsService,
    geminiService,
    wslService,
    windowChromeService
  } = deps;

  ipcMain.handle(IPC_CHANNELS.APP_INFO, () => runtimeInfo);

  ipcMain.handle(IPC_CHANNELS.WINDOW_SYNC_THEME, (_event, themeId: string) => {
    windowChromeService.syncTheme(themeId);
  });

  // -------------------- 워크스페이스 --------------------
  ipcMain.handle(IPC_CHANNELS.WORKSPACE_LIST, () => workspaceService.listWorkspaces());

  ipcMain.handle(IPC_CHANNELS.WORKSPACE_PICK_AND_ADD, async (_event, defaultPath?: string) => {
    const win = getMainWindow();
    const dialogOpts: Electron.OpenDialogOptions = {
      title: 'Markdown 워크스페이스 폴더 선택',
      defaultPath: defaultPath?.trim() || undefined,
      properties: ['openDirectory']
    };
    const result = win
      ? await dialog.showOpenDialog(win, dialogOpts)
      : await dialog.showOpenDialog(dialogOpts);
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    const workspace = workspaceService.addWorkspace(result.filePaths[0], { backgroundScan: true });
    watcherManager.watchWorkspace(workspace);
    return workspace;
  });

  ipcMain.handle(IPC_CHANNELS.WORKSPACE_ADD_BY_PATH, (_event, rootPath: string) => {
    const workspace = workspaceService.addWorkspace(rootPath, { backgroundScan: true });
    watcherManager.watchWorkspace(workspace);
    return workspace;
  });

  // -------------------- WSL 디렉터리 탐색 --------------------
  ipcMain.handle(IPC_CHANNELS.WSL_LIST_DISTROS, () => wslService.listDistros());

  ipcMain.handle(IPC_CHANNELS.WSL_RESOLVE_HOME, (_event, distro: string) =>
    wslService.resolveHome(distro)
  );

  ipcMain.handle(
    IPC_CHANNELS.WSL_LIST_DIRS,
    (_event, distro: string, rawPath: string, includeHidden = false) =>
      wslService.listSubdirectories(distro, rawPath, includeHidden)
  );

  ipcMain.handle(IPC_CHANNELS.WORKSPACE_REMOVE, (_event, workspaceId: string) => {
    watcherManager.unwatchWorkspace(workspaceId);
    workspaceService.removeWorkspace(workspaceId);
  });

  ipcMain.handle(IPC_CHANNELS.WORKSPACE_GET_TREE, (_event, workspaceId: string) =>
    workspaceService.getWorkspaceTree(workspaceId)
  );

  ipcMain.handle(IPC_CHANNELS.WORKSPACE_RESCAN, (_event, workspaceId: string) => {
    workspaceService.invalidateTreeCache(workspaceId);
    workspaceService.scheduleBackgroundRefresh(workspaceId);
  });

  // -------------------- 파일 CRUD --------------------
  ipcMain.handle(IPC_CHANNELS.FILE_READ, (_event, filePath: string) =>
    workspaceService.readDocument(filePath)
  );

  ipcMain.handle(IPC_CHANNELS.FILE_SAVE, (_event, filePath: string, content: string) =>
    workspaceService.saveDocument(filePath, content)
  );

  ipcMain.handle(IPC_CHANNELS.FILE_CREATE, (_event, req: CreateEntryRequest) =>
    workspaceService.createEntry(req)
  );

  ipcMain.handle(IPC_CHANNELS.FILE_RENAME, (_event, req: RenameEntryRequest) =>
    workspaceService.renameEntry(req)
  );

  ipcMain.handle(IPC_CHANNELS.FILE_MOVE, (_event, req: MoveEntryRequest) =>
    workspaceService.moveEntry(req)
  );

  ipcMain.handle(IPC_CHANNELS.FILE_TRASH, (_event, workspaceId: string, targetPath: string) =>
    workspaceService.trashEntry(workspaceId, targetPath)
  );

  ipcMain.handle(IPC_CHANNELS.FILE_REVEAL_IN_EXPLORER, (_event, targetPath: string) => {
    workspaceService.revealInExplorer(targetPath);
  });

  // -------------------- 분류 및 검색 --------------------
  ipcMain.handle(IPC_CHANNELS.CATALOG_LIST_CATEGORIES, () => catalog.listCategories());

  ipcMain.handle(
    IPC_CHANNELS.CATALOG_CREATE_CATEGORY,
    (_event, name: string, parentId: string | null, color: string) =>
      catalog.createCategory(name, parentId, color)
  );

  ipcMain.handle(
    IPC_CHANNELS.CATALOG_UPDATE_CATEGORY,
    (_event, id: string, name: string, color: string) => catalog.updateCategory(id, name, color)
  );

  ipcMain.handle(IPC_CHANNELS.CATALOG_DELETE_CATEGORY, (_event, id: string) => {
    catalog.deleteCategory(id);
  });

  ipcMain.handle(IPC_CHANNELS.CATALOG_LIST_TAGS, () => catalog.listTags());

  ipcMain.handle(
    IPC_CHANNELS.CATALOG_SET_DOCUMENT_CATEGORY,
    (_event, documentId: string, categoryId: string | null) =>
      catalog.setDocumentCategory(documentId, categoryId)
  );

  ipcMain.handle(
    IPC_CHANNELS.CATALOG_SET_DOCUMENT_TAGS,
    (_event, documentId: string, tags: string[]) => catalog.setDocumentTags(documentId, tags)
  );

  ipcMain.handle(IPC_CHANNELS.CATALOG_TOGGLE_FAVORITE, (_event, documentId: string) =>
    catalog.toggleFavorite(documentId)
  );

  ipcMain.handle(IPC_CHANNELS.CATALOG_SEARCH, (_event, filter: SearchFilter) =>
    catalog.searchDocuments(filter)
  );

  // -------------------- 문서 위치 책갈피 --------------------
  ipcMain.handle(IPC_CHANNELS.BOOKMARK_LIST, (_event, documentId?: string) =>
    catalog.listBookmarks(documentId)
  );

  ipcMain.handle(IPC_CHANNELS.BOOKMARK_CREATE, (_event, req: CreateBookmarkRequest) =>
    catalog.createBookmark(req)
  );

  ipcMain.handle(IPC_CHANNELS.BOOKMARK_UPDATE, (_event, req: UpdateBookmarkRequest) =>
    catalog.updateBookmark(req)
  );

  ipcMain.handle(IPC_CHANNELS.BOOKMARK_DELETE, (_event, id: string) => {
    catalog.deleteBookmark(id);
  });

  // -------------------- 설정 (API Key 암호화 저장) --------------------
  ipcMain.handle(IPC_CHANNELS.SETTINGS_GET, () => settingsService.getSettingsView());

  ipcMain.handle(IPC_CHANNELS.SETTINGS_UPDATE, (_event, req: UpdateSettingsRequest) =>
    settingsService.updateSettings(req)
  );

  // -------------------- Gemini AI 및 외부 웹 검색 --------------------
  ipcMain.handle(IPC_CHANNELS.AI_ASK_GEMINI, (_event, req: GeminiAskRequest) =>
    geminiService.ask(req)
  );

  ipcMain.handle(IPC_CHANNELS.AI_TEST_GEMINI, () => geminiService.testConnection());

  ipcMain.handle(IPC_CHANNELS.AI_LIST_GEMINI_MODELS, () => geminiService.listAvailableModels());

  ipcMain.handle(IPC_CHANNELS.EXTERNAL_OPEN_URL, async (_event, url: string) => {
    if (!/^https?:\/\//i.test(url)) {
      throw new Error('허용되지 않은 URL 스킴입니다. http 또는 https만 열 수 있습니다.');
    }
    await shell.openExternal(url);
  });

  // -------------------- 내보내기 --------------------
  ipcMain.handle(
    IPC_CHANNELS.EXPORT_PICK_OUTPUT,
    async (
      _event,
      format: 'pdf' | 'docx',
      mode: 'single' | 'batch' | 'merge',
      defaultName: string
    ) => {
      const win = getMainWindow();
      if (mode === 'batch') {
        const opts: Electron.OpenDialogOptions = {
          title: '일괄 내보내기 저장 폴더 선택',
          properties: ['openDirectory', 'createDirectory']
        };
        const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
        return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0];
      }

      const ext = format === 'pdf' ? 'pdf' : 'docx';
      const label = format === 'pdf' ? 'PDF 문서' : 'Word 문서 (.docx)';
      const saveOpts: Electron.SaveDialogOptions = {
        title: `${label}로 내보내기`,
        defaultPath: `${defaultName}.${ext}`,
        filters: [{ name: label, extensions: [ext] }]
      };
      const res = win
        ? await dialog.showSaveDialog(win, saveOpts)
        : await dialog.showSaveDialog(saveOpts);
      return res.canceled || !res.filePath ? null : res.filePath;
    }
  );

  ipcMain.handle(IPC_CHANNELS.EXPORT_START, (_event, options: ExportOptions) => {
    const jobId = exportOrchestrator.startExport(options);
    return { jobId };
  });

  ipcMain.handle(IPC_CHANNELS.EXPORT_CANCEL, (_event, jobId: string) => {
    exportOrchestrator.cancelExport(jobId);
  });
}
