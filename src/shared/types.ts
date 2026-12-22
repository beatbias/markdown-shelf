export interface Workspace {
  id: string;
  name: string;
  rootPath: string;
  createdAt: number;
}

export interface FileNode {
  name: string;
  path: string;
  relativePath: string;
  workspaceId: string;
  kind: 'directory' | 'file';
  children?: FileNode[];
  mtimeMs?: number;
  sizeBytes?: number;
}

export interface Category {
  id: string;
  name: string;
  parentId: string | null;
  color: string;
}

export interface TagSummary {
  id: string;
  name: string;
  count: number;
}

export interface DocumentMetadata {
  documentId: string;
  workspaceId: string;
  filePath: string;
  relativePath: string;
  title: string;
  categoryId: string | null;
  isFavorite: boolean;
  tags: string[];
  frontmatterTags: string[];
  frontmatterCategory: string | null;
  mtimeMs: number;
  sizeBytes: number;
}

export interface DocumentContent {
  filePath: string;
  workspaceId: string;
  rawContent: string;
  bodyContent: string;
  frontmatter: Record<string, unknown>;
  mtimeMs: number;
  metadata: DocumentMetadata;
}

export interface SearchFilter {
  query?: string;
  workspaceId?: string | null;
  categoryId?: string | null;
  tag?: string | null;
  favoritesOnly?: boolean;
  limit?: number;
  offset?: number;
}

export interface SearchResponse {
  items: SearchResultItem[];
  totalCount: number;
  hasMore: boolean;
}

export interface SearchResultItem {
  documentId: string;
  workspaceId: string;
  filePath: string;
  relativePath: string;
  title: string;
  snippet: string;
  categoryId: string | null;
  isFavorite: boolean;
  tags: string[];
  mtimeMs: number;
}

export interface TocHeading {
  id: string;
  level: number;
  text: string;
}

export type ExportFormat = 'pdf' | 'docx';
export type ExportMode = 'single' | 'batch' | 'merge';
export type PageSizeOption = 'A4' | 'Letter';
export type PageOrientation = 'portrait' | 'landscape';

export interface ExportOptions {
  format: ExportFormat;
  mode: ExportMode;
  filePaths: string[];
  outputPath: string;
  pageSize: PageSizeOption;
  orientation: PageOrientation;
  marginMm: number;
  includeToc: boolean;
  includeHeaderFooter: boolean;
  mergedTitle?: string;
}

export interface ExportProgressEvent {
  jobId: string;
  status: 'running' | 'completed' | 'cancelled' | 'error';
  completedCount: number;
  totalCount: number;
  currentFile: string;
  outputPaths: string[];
  errorMessage?: string;
}

export interface FileWatchEvent {
  workspaceId: string;
  kind: 'add' | 'change' | 'unlink' | 'addDir' | 'unlinkDir';
  filePath: string;
}

export interface WorkspaceRefreshEvent {
  workspaceId: string;
  status: 'scanning' | 'idle';
  changed: boolean;
}

export type AppThemeId = 'light' | 'sepia' | 'dark' | 'nord' | 'forest';

export interface AppRuntimeInfo {
  version: string;
  platform: NodeJS.Platform;
  isPortable: boolean;
  dataDir: string;
}

export interface CreateEntryRequest {
  workspaceId: string;
  parentDir: string;
  name: string;
  kind: 'file' | 'directory';
  initialContent?: string;
}

export interface RenameEntryRequest {
  workspaceId: string;
  oldPath: string;
  newName: string;
}

export interface MoveEntryRequest {
  workspaceId: string;
  sourcePath: string;
  targetDir: string;
}

export interface DocumentBookmark {
  id: string;
  documentId: string;
  filePath: string;
  documentTitle: string;
  quoteText: string;
  headingId: string | null;
  headingText: string | null;
  scrollRatio: number;
  note: string;
  tags: string[];
  color: string;
  createdAt: number;
}

export interface CreateBookmarkRequest {
  documentId: string;
  quoteText: string;
  headingId: string | null;
  headingText: string | null;
  scrollRatio: number;
  note: string;
  tags: string[];
  color?: string;
}

export interface UpdateBookmarkRequest {
  id: string;
  note: string;
  tags: string[];
  color?: string;
}

export interface AppSettingsView {
  hasGeminiApiKey: boolean;
  geminiApiKeyMasked: string;
  geminiModel: string;
  geminiSystemPrompt: string;
}

export interface UpdateSettingsRequest {
  geminiApiKey?: string | null; // undefined: 유지, '': 삭제, 문자열: 암호화 저장
  geminiModel?: string;
  geminiSystemPrompt?: string;
}

export type GeminiAskPurpose = 'replace' | 'annotate' | 'general';

export interface GeminiAskRequest {
  selectedText: string;
  prompt: string;
  documentTitle?: string;
  modelOverride?: string;
  purpose?: GeminiAskPurpose;
}

export interface GeminiAskResponse {
  text: string;
  model: string;
}

export interface GeminiTestResult {
  ok: boolean;
  message: string;
}

export interface GeminiModelOption {
  id: string;
  displayName: string;
  description: string;
}

export interface WslDistroInfo {
  name: string;
  state: string;
  version: string;
  isDefault: boolean;
}

export interface WslHomeInfo {
  distro: string;
  linuxHome: string;
  uncHome: string;
  accessible: boolean;
}

export interface WslDirectoryEntry {
  name: string;
  linuxPath: string;
  uncPath: string;
}

export interface WslDirectoryListResult {
  distro: string;
  linuxPath: string;
  uncPath: string;
  parentLinuxPath: string | null;
  subdirectories: WslDirectoryEntry[];
}
