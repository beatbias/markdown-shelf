import type {
  AppRuntimeInfo,
  AppSettingsView,
  AppThemeId,
  Category,
  CreateBookmarkRequest,
  CreateEntryRequest,
  DocumentBookmark,
  DocumentContent,
  DocumentMetadata,
  ExportOptions,
  ExportProgressEvent,
  FileNode,
  FileWatchEvent,
  GeminiAskRequest,
  GeminiAskResponse,
  GeminiModelOption,
  GeminiTestResult,
  MoveEntryRequest,
  RenameEntryRequest,
  SearchFilter,
  SearchResponse,
  TagSummary,
  UpdateBookmarkRequest,
  UpdateSettingsRequest,
  Workspace,
  WorkspaceRefreshEvent,
  WslDirectoryListResult,
  WslDistroInfo,
  WslHomeInfo
} from './types';

export const IPC_CHANNELS = {
  APP_INFO: 'app:info',
  WINDOW_SYNC_THEME: 'window:syncTheme',

  WORKSPACE_LIST: 'workspace:list',
  WORKSPACE_PICK_AND_ADD: 'workspace:pickAndAdd',
  WORKSPACE_ADD_BY_PATH: 'workspace:addByPath',
  WORKSPACE_REMOVE: 'workspace:remove',
  WORKSPACE_GET_TREE: 'workspace:getTree',
  WORKSPACE_RESCAN: 'workspace:rescan',

  WSL_LIST_DISTROS: 'wsl:listDistros',
  WSL_RESOLVE_HOME: 'wsl:resolveHome',
  WSL_LIST_DIRS: 'wsl:listDirs',

  FILE_READ: 'file:read',
  FILE_SAVE: 'file:save',
  FILE_CREATE: 'file:create',
  FILE_RENAME: 'file:rename',
  FILE_MOVE: 'file:move',
  FILE_TRASH: 'file:trash',
  FILE_REVEAL_IN_EXPLORER: 'file:revealInExplorer',

  CATALOG_LIST_CATEGORIES: 'catalog:listCategories',
  CATALOG_CREATE_CATEGORY: 'catalog:createCategory',
  CATALOG_UPDATE_CATEGORY: 'catalog:updateCategory',
  CATALOG_DELETE_CATEGORY: 'catalog:deleteCategory',
  CATALOG_LIST_TAGS: 'catalog:listTags',
  CATALOG_SET_DOCUMENT_CATEGORY: 'catalog:setDocumentCategory',
  CATALOG_SET_DOCUMENT_TAGS: 'catalog:setDocumentTags',
  CATALOG_TOGGLE_FAVORITE: 'catalog:toggleFavorite',
  CATALOG_SEARCH: 'catalog:search',

  BOOKMARK_LIST: 'bookmark:list',
  BOOKMARK_CREATE: 'bookmark:create',
  BOOKMARK_UPDATE: 'bookmark:update',
  BOOKMARK_DELETE: 'bookmark:delete',

  SETTINGS_GET: 'settings:get',
  SETTINGS_UPDATE: 'settings:update',

  AI_ASK_GEMINI: 'ai:askGemini',
  AI_TEST_GEMINI: 'ai:testGemini',
  AI_LIST_GEMINI_MODELS: 'ai:listGeminiModels',
  EXTERNAL_OPEN_URL: 'external:openUrl',

  EXPORT_PICK_OUTPUT: 'export:pickOutput',
  EXPORT_START: 'export:start',
  EXPORT_CANCEL: 'export:cancel',

  EVENT_FILE_WATCH: 'event:fileWatch',
  EVENT_EXPORT_PROGRESS: 'event:exportProgress',
  EVENT_WORKSPACE_REFRESH: 'event:workspaceRefresh'
} as const;

export interface MdApi {
  getAppInfo(): Promise<AppRuntimeInfo>;
  syncWindowTheme(themeId: AppThemeId): Promise<void>;

  listWorkspaces(): Promise<Workspace[]>;
  pickAndAddWorkspace(defaultPath?: string): Promise<Workspace | null>;
  addWorkspaceByPath(rootPath: string): Promise<Workspace>;
  removeWorkspace(workspaceId: string): Promise<void>;
  getWorkspaceTree(workspaceId: string): Promise<FileNode[]>;
  rescanWorkspace(workspaceId: string): Promise<void>;

  listWslDistros(): Promise<WslDistroInfo[]>;
  resolveWslHome(distro: string): Promise<WslHomeInfo>;
  listWslSubdirectories(
    distro: string,
    rawPath: string,
    includeHidden?: boolean
  ): Promise<WslDirectoryListResult>;

  readDocument(filePath: string): Promise<DocumentContent>;
  saveDocument(filePath: string, content: string): Promise<DocumentContent>;
  createEntry(req: CreateEntryRequest): Promise<string>;
  renameEntry(req: RenameEntryRequest): Promise<string>;
  moveEntry(req: MoveEntryRequest): Promise<string>;
  trashEntry(workspaceId: string, targetPath: string): Promise<void>;
  revealInExplorer(targetPath: string): Promise<void>;

  listCategories(): Promise<Category[]>;
  createCategory(name: string, parentId: string | null, color: string): Promise<Category>;
  updateCategory(id: string, name: string, color: string): Promise<Category>;
  deleteCategory(id: string): Promise<void>;
  listTags(): Promise<TagSummary[]>;
  setDocumentCategory(documentId: string, categoryId: string | null): Promise<DocumentMetadata>;
  setDocumentTags(documentId: string, tags: string[]): Promise<DocumentMetadata>;
  toggleFavorite(documentId: string): Promise<DocumentMetadata>;
  searchDocuments(filter: SearchFilter): Promise<SearchResponse>;

  listBookmarks(documentId?: string): Promise<DocumentBookmark[]>;
  createBookmark(req: CreateBookmarkRequest): Promise<DocumentBookmark>;
  updateBookmark(req: UpdateBookmarkRequest): Promise<DocumentBookmark>;
  deleteBookmark(id: string): Promise<void>;

  getSettings(): Promise<AppSettingsView>;
  updateSettings(req: UpdateSettingsRequest): Promise<AppSettingsView>;

  askGemini(req: GeminiAskRequest): Promise<GeminiAskResponse>;
  testGeminiConnection(): Promise<GeminiTestResult>;
  listGeminiModels(): Promise<GeminiModelOption[]>;
  openExternalUrl(url: string): Promise<void>;

  pickExportOutput(
    format: 'pdf' | 'docx',
    mode: 'single' | 'batch' | 'merge',
    defaultName: string
  ): Promise<string | null>;
  startExport(options: ExportOptions): Promise<{ jobId: string }>;
  cancelExport(jobId: string): Promise<void>;

  onFileWatch(listener: (event: FileWatchEvent) => void): () => void;
  onExportProgress(listener: (event: ExportProgressEvent) => void): () => void;
  onWorkspaceRefresh(listener: (event: WorkspaceRefreshEvent) => void): () => void;
}
