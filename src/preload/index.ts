import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS, type MdApi } from '@shared/ipcContract';
import type {
  AppThemeId,
  CreateBookmarkRequest,
  CreateEntryRequest,
  ExportOptions,
  ExportProgressEvent,
  FileWatchEvent,
  GeminiAskRequest,
  MoveEntryRequest,
  RenameEntryRequest,
  SearchFilter,
  UpdateBookmarkRequest,
  UpdateSettingsRequest,
  WorkspaceRefreshEvent
} from '@shared/types';

const api: MdApi = {
  getAppInfo: () => ipcRenderer.invoke(IPC_CHANNELS.APP_INFO),
  syncWindowTheme: (themeId: AppThemeId) =>
    ipcRenderer.invoke(IPC_CHANNELS.WINDOW_SYNC_THEME, themeId),

  listWorkspaces: () => ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_LIST),
  pickAndAddWorkspace: (defaultPath?: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_PICK_AND_ADD, defaultPath),
  addWorkspaceByPath: (rootPath: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_ADD_BY_PATH, rootPath),
  removeWorkspace: (workspaceId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_REMOVE, workspaceId),
  getWorkspaceTree: (workspaceId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_GET_TREE, workspaceId),
  rescanWorkspace: (workspaceId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_RESCAN, workspaceId),

  listWslDistros: () => ipcRenderer.invoke(IPC_CHANNELS.WSL_LIST_DISTROS),
  resolveWslHome: (distro: string) => ipcRenderer.invoke(IPC_CHANNELS.WSL_RESOLVE_HOME, distro),
  listWslSubdirectories: (distro: string, rawPath: string, includeHidden?: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.WSL_LIST_DIRS, distro, rawPath, includeHidden),

  readDocument: (filePath: string) => ipcRenderer.invoke(IPC_CHANNELS.FILE_READ, filePath),
  saveDocument: (filePath: string, content: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.FILE_SAVE, filePath, content),
  createEntry: (req: CreateEntryRequest) => ipcRenderer.invoke(IPC_CHANNELS.FILE_CREATE, req),
  renameEntry: (req: RenameEntryRequest) => ipcRenderer.invoke(IPC_CHANNELS.FILE_RENAME, req),
  moveEntry: (req: MoveEntryRequest) => ipcRenderer.invoke(IPC_CHANNELS.FILE_MOVE, req),
  trashEntry: (workspaceId: string, targetPath: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.FILE_TRASH, workspaceId, targetPath),
  revealInExplorer: (targetPath: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.FILE_REVEAL_IN_EXPLORER, targetPath),

  listCategories: () => ipcRenderer.invoke(IPC_CHANNELS.CATALOG_LIST_CATEGORIES),
  createCategory: (name: string, parentId: string | null, color: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.CATALOG_CREATE_CATEGORY, name, parentId, color),
  updateCategory: (id: string, name: string, color: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.CATALOG_UPDATE_CATEGORY, id, name, color),
  deleteCategory: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.CATALOG_DELETE_CATEGORY, id),
  listTags: () => ipcRenderer.invoke(IPC_CHANNELS.CATALOG_LIST_TAGS),
  setDocumentCategory: (documentId: string, categoryId: string | null) =>
    ipcRenderer.invoke(IPC_CHANNELS.CATALOG_SET_DOCUMENT_CATEGORY, documentId, categoryId),
  setDocumentTags: (documentId: string, tags: string[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.CATALOG_SET_DOCUMENT_TAGS, documentId, tags),
  toggleFavorite: (documentId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.CATALOG_TOGGLE_FAVORITE, documentId),
  searchDocuments: (filter: SearchFilter) =>
    ipcRenderer.invoke(IPC_CHANNELS.CATALOG_SEARCH, filter),

  listBookmarks: (documentId?: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.BOOKMARK_LIST, documentId),
  createBookmark: (req: CreateBookmarkRequest) =>
    ipcRenderer.invoke(IPC_CHANNELS.BOOKMARK_CREATE, req),
  updateBookmark: (req: UpdateBookmarkRequest) =>
    ipcRenderer.invoke(IPC_CHANNELS.BOOKMARK_UPDATE, req),
  deleteBookmark: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.BOOKMARK_DELETE, id),

  getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET),
  updateSettings: (req: UpdateSettingsRequest) =>
    ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_UPDATE, req),

  askGemini: (req: GeminiAskRequest) => ipcRenderer.invoke(IPC_CHANNELS.AI_ASK_GEMINI, req),
  testGeminiConnection: () => ipcRenderer.invoke(IPC_CHANNELS.AI_TEST_GEMINI),
  listGeminiModels: () => ipcRenderer.invoke(IPC_CHANNELS.AI_LIST_GEMINI_MODELS),
  openExternalUrl: (url: string) => ipcRenderer.invoke(IPC_CHANNELS.EXTERNAL_OPEN_URL, url),

  pickExportOutput: (
    format: 'pdf' | 'docx',
    mode: 'single' | 'batch' | 'merge',
    defaultName: string
  ) => ipcRenderer.invoke(IPC_CHANNELS.EXPORT_PICK_OUTPUT, format, mode, defaultName),
  startExport: (options: ExportOptions) => ipcRenderer.invoke(IPC_CHANNELS.EXPORT_START, options),
  cancelExport: (jobId: string) => ipcRenderer.invoke(IPC_CHANNELS.EXPORT_CANCEL, jobId),

  onFileWatch: (listener: (event: FileWatchEvent) => void) => {
    const wrapped = (_ipcEvent: Electron.IpcRendererEvent, payload: FileWatchEvent): void => {
      listener(payload);
    };
    ipcRenderer.on(IPC_CHANNELS.EVENT_FILE_WATCH, wrapped);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.EVENT_FILE_WATCH, wrapped);
    };
  },

  onExportProgress: (listener: (event: ExportProgressEvent) => void) => {
    const wrapped = (_ipcEvent: Electron.IpcRendererEvent, payload: ExportProgressEvent): void => {
      listener(payload);
    };
    ipcRenderer.on(IPC_CHANNELS.EVENT_EXPORT_PROGRESS, wrapped);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.EVENT_EXPORT_PROGRESS, wrapped);
    };
  },

  onWorkspaceRefresh: (listener: (event: WorkspaceRefreshEvent) => void) => {
    const wrapped = (
      _ipcEvent: Electron.IpcRendererEvent,
      payload: WorkspaceRefreshEvent
    ): void => {
      listener(payload);
    };
    ipcRenderer.on(IPC_CHANNELS.EVENT_WORKSPACE_REFRESH, wrapped);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.EVENT_WORKSPACE_REFRESH, wrapped);
    };
  }
};

contextBridge.exposeInMainWorld('mdApi', api);
