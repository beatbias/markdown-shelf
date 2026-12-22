import { create } from 'zustand';
import type {
  AppRuntimeInfo,
  AppSettingsView,
  Category,
  CreateBookmarkRequest,
  DocumentBookmark,
  DocumentContent,
  ExportProgressEvent,
  FileNode,
  SearchResultItem,
  TagSummary,
  TocHeading,
  UpdateBookmarkRequest,
  UpdateSettingsRequest,
  Workspace
} from '@shared/types';
import { getThemePreset, isAppThemeId, type AppThemeId } from '../lib/themes';
import { getModKeyLabel } from '../lib/platform';
import {
  clampDocFontSize,
  DEFAULT_DOC_FONT_SIZE,
  DEFAULT_FONT_PRESET,
  DOC_FONT_SIZE_MAX,
  DOC_FONT_SIZE_MIN,
  isFontPresetId,
  resolveFontFamily,
  type FontPresetId
} from '../lib/fonts';
import {
  applyFootnoteAnnotationToMarkdown,
  applyReplacementToMarkdown
} from '../lib/textApply';
import {
  findTabById,
  isContentModified,
  removeTabs,
  removeTabsByPathPrefix,
  removeTabsByWorkspace,
  renameTabPaths,
  reorderTabs as reorderTabList,
  restoreOriginalLineEndings,
  toTabId,
  upsertTab,
  type DocumentTab
} from './tabState';

export type SidebarTab = 'files' | 'categories' | 'tags' | 'favorites';
export type ViewMode = 'viewer' | 'split' | 'editor';
export type ContentWidthMode = 'narrow' | 'standard' | 'wide' | 'full';
export type SettingsSectionId = 'appearance' | 'typography' | 'gemini' | 'about';

export const CONTENT_WIDTH_CONFIG: Record<
  ContentWidthMode,
  { label: string; maxWidth: string; shortLabel: string }
> = {
  narrow: { label: '좁게 (768px)', maxWidth: '768px', shortLabel: '좁게' },
  standard: { label: '표준 (1024px)', maxWidth: '1024px', shortLabel: '표준' },
  wide: { label: '넓게 (1360px)', maxWidth: '1360px', shortLabel: '넓게' },
  full: { label: '전체 너비 (100%)', maxWidth: '100%', shortLabel: '전체' }
};

export interface GeminiWindowState {
  open: boolean;
  selectedText: string;
  documentTitle: string;
  filePath: string;
  initialPrompt: string;
}

export interface BookmarkJumpTarget {
  bookmark: DocumentBookmark;
  seq: number;
}

export interface FloatingPos {
  x: number;
  y: number;
}

const SEARCH_PAGE_SIZE = 100;
const LEFT_PANEL_MIN = 200;
const LEFT_PANEL_MAX = 520;
const LEFT_PANEL_DEFAULT = 280;
const RIGHT_PANEL_MIN = 200;
const RIGHT_PANEL_MAX = 480;
const RIGHT_PANEL_DEFAULT = 264;

interface ToastState {
  kind: 'info' | 'error';
  text: string;
}

interface ActiveTabProjection {
  activeDocument: DocumentContent | null;
  editorContent: string;
  isDirty: boolean;
  hasExternalConflict: boolean;
}

function projectActiveTab(
  tabs: readonly DocumentTab[],
  activeTabId: string | null
): ActiveTabProjection {
  const active = findTabById(tabs, activeTabId);
  if (!active) {
    return {
      activeDocument: null,
      editorContent: '',
      isDirty: false,
      hasExternalConflict: false
    };
  }
  return {
    activeDocument: active.document,
    editorContent: active.editorContent,
    isDirty: active.isDirty,
    hasExternalConflict: active.hasExternalConflict
  };
}

interface AppStoreState {
  runtimeInfo: AppRuntimeInfo | null;
  theme: AppThemeId;
  sidebarTab: SidebarTab;
  viewMode: ViewMode;

  leftPanelVisible: boolean;
  rightPanelVisible: boolean;
  leftPanelWidth: number;
  rightPanelWidth: number;

  floatingToolbarCollapsed: boolean;
  floatingToolbarPos: FloatingPos | null;
  searchFocusTrigger: number;
  contentWidthMode: ContentWidthMode;
  fontPreset: FontPresetId;
  customFontFamily: string;
  docFontSize: number;
  uiFontPreset: FontPresetId;
  uiCustomFontFamily: string;

  bookmarks: DocumentBookmark[];
  pendingBookmarkJump: BookmarkJumpTarget | null;

  settings: AppSettingsView | null;
  settingsModalOpen: boolean;
  settingsModalSection: SettingsSectionId;
  geminiWindow: GeminiWindowState;

  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  treesByWorkspace: Record<string, FileNode[]>;
  scanningWorkspaceIds: string[];

  categories: Category[];
  tags: TagSummary[];
  selectedCategoryId: string | null;
  selectedTag: string | null;
  searchQuery: string;
  searchResults: SearchResultItem[];
  searchTotalCount: number;
  searchHasMore: boolean;

  tabs: DocumentTab[];
  activeTabId: string | null;
  pendingCloseTabIds: string[];

  // 활성 탭 파생 상태 (기존 컴포넌트 하위 호환 유지)
  activeDocument: DocumentContent | null;
  editorContent: string;
  isDirty: boolean;
  hasExternalConflict: boolean;
  tocHeadings: TocHeading[];

  selectedExportPaths: string[];
  exportDialogOpen: boolean;
  categoryModalOpen: boolean;
  wslModalOpen: boolean;
  exportProgress: ExportProgressEvent | null;
  toast: ToastState | null;

  initialize: () => Promise<void>;
  setTheme: (theme: AppThemeId) => void;
  setSidebarTab: (tab: SidebarTab) => void;
  setViewMode: (mode: ViewMode) => void;
  setTocHeadings: (headings: TocHeading[]) => void;

  toggleLeftPanel: () => void;
  toggleRightPanel: () => void;
  setLeftPanelWidth: (width: number) => void;
  setRightPanelWidth: (width: number) => void;
  resetLeftPanelWidth: () => void;
  resetRightPanelWidth: () => void;

  toggleFloatingToolbarCollapsed: () => void;
  setFloatingToolbarPos: (pos: FloatingPos | null) => void;
  resetFloatingToolbarPos: () => void;
  focusSearchInput: () => void;
  setContentWidthMode: (mode: ContentWidthMode) => void;
  cycleContentWidthMode: () => void;
  setFontPreset: (preset: FontPresetId) => void;
  setCustomFontFamily: (family: string) => void;
  setDocFontSize: (size: number) => void;
  setUiFontPreset: (preset: FontPresetId) => void;
  setUiCustomFontFamily: (family: string) => void;

  refreshBookmarks: () => Promise<void>;
  createBookmark: (req: CreateBookmarkRequest) => Promise<void>;
  updateBookmark: (req: UpdateBookmarkRequest) => Promise<void>;
  deleteBookmark: (id: string) => Promise<void>;
  jumpToBookmark: (bookmark: DocumentBookmark) => Promise<void>;
  clearPendingBookmarkJump: () => void;

  loadSettings: () => Promise<void>;
  updateSettings: (req: UpdateSettingsRequest) => Promise<{ ok: boolean; error?: string }>;
  setSettingsModalOpen: (open: boolean, section?: SettingsSectionId) => void;
  setSettingsModalSection: (section: SettingsSectionId) => void;

  openGeminiWindow: (selectedText: string, initialPrompt?: string) => void;
  closeGeminiWindow: () => void;
  applyGeminiResultToActiveDoc: (
    mode: 'replace' | 'append',
    selectedText: string,
    aiText: string
  ) => boolean;

  pickAndAddWorkspace: (defaultPath?: string) => Promise<void>;
  addWorkspaceByPath: (rootPath: string) => Promise<boolean>;
  removeWorkspace: (workspaceId: string) => Promise<void>;
  setActiveWorkspaceId: (workspaceId: string | null) => void;
  refreshWorkspaceTree: (workspaceId: string) => Promise<void>;
  triggerBackgroundRescan: (workspaceId: string) => Promise<void>;
  setWorkspaceScanning: (workspaceId: string, scanning: boolean) => void;
  refreshAllTreesAndCatalog: () => Promise<void>;

  openDocument: (filePath: string) => Promise<void>;
  activateTab: (tabId: string) => void;
  activateRelativeTab: (delta: 1 | -1) => void;
  activateTabByIndex: (index: number) => void;
  requestCloseTab: (tabId: string) => void;
  requestCloseOtherTabs: (keepTabId: string) => void;
  requestCloseAllTabs: () => void;
  confirmClosePendingTabs: (saveBeforeClose: boolean) => Promise<void>;
  cancelClosePendingTabs: () => void;
  reorderTabs: (fromIndex: number, toIndex: number) => void;
  setTabScrollTop: (tabId: string, scrollTop: number) => void;

  setTabEditorContent: (tabId: string, content: string) => void;
  setEditorContent: (content: string) => void;
  saveActiveDocument: () => Promise<void>;
  reloadActiveDocument: () => Promise<void>;
  dismissExternalConflict: () => void;
  handleExternalFileChanged: (filePath: string) => Promise<void>;

  createEntry: (
    workspaceId: string,
    parentDir: string,
    name: string,
    kind: 'file' | 'directory'
  ) => Promise<void>;
  renameEntry: (workspaceId: string, oldPath: string, newName: string) => Promise<void>;
  moveEntry: (workspaceId: string, sourcePath: string, targetDir: string) => Promise<void>;
  trashEntry: (workspaceId: string, targetPath: string) => Promise<void>;

  setSearchQuery: (query: string) => void;
  setSelectedCategoryId: (categoryId: string | null) => void;
  setSelectedTag: (tag: string | null) => void;
  runSearch: (append?: boolean) => Promise<void>;
  loadMoreSearchResults: () => Promise<void>;

  createCategory: (name: string, parentId: string | null, color: string) => Promise<void>;
  updateCategory: (id: string, name: string, color: string) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;
  setActiveDocCategory: (categoryId: string | null) => Promise<void>;
  setActiveDocTags: (tags: string[]) => Promise<void>;
  toggleActiveDocFavorite: () => Promise<void>;

  toggleExportPathSelection: (filePath: string) => void;
  clearExportPathSelection: () => void;
  setExportDialogOpen: (open: boolean) => void;
  setCategoryModalOpen: (open: boolean) => void;
  setWslModalOpen: (open: boolean) => void;
  setExportProgress: (event: ExportProgressEvent | null) => void;
  showToast: (kind: 'info' | 'error', text: string) => void;
  clearToast: () => void;
}

function loadInitialTheme(): AppThemeId {
  try {
    const saved = localStorage.getItem('markdown-shelf-theme');
    if (saved && isAppThemeId(saved)) {
      return saved;
    }
  } catch {
    // 무시
  }
  return 'light';
}

function loadStoredNumber(key: string, fallback: number, min: number, max: number): number {
  try {
    const raw = localStorage.getItem(key);
    const num = Number(raw);
    if (Number.isFinite(num) && num >= min && num <= max) {
      return num;
    }
  } catch {
    // 무시
  }
  return fallback;
}

function loadStoredBoolean(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // 무시
  }
  return fallback;
}

function loadStoredContentWidth(): ContentWidthMode {
  try {
    const raw = localStorage.getItem('markdown-shelf-content-width');
    if (raw === 'narrow' || raw === 'standard' || raw === 'wide' || raw === 'full') {
      return raw;
    }
  } catch {
    // 무시
  }
  return 'standard';
}

function loadStoredFloatingPos(): FloatingPos | null {
  try {
    const raw = localStorage.getItem('markdown-shelf-floating-pos');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (
      parsed &&
      typeof parsed === 'object' &&
      'x' in parsed &&
      'y' in parsed &&
      typeof (parsed as FloatingPos).x === 'number' &&
      typeof (parsed as FloatingPos).y === 'number'
    ) {
      return { x: (parsed as FloatingPos).x, y: (parsed as FloatingPos).y };
    }
  } catch {
    // 무시
  }
  return null;
}

function applyThemeToDocument(themeId: AppThemeId): void {
  const preset = getThemePreset(themeId);
  const root = document.documentElement;
  root.setAttribute('data-theme', preset.id);
  if (preset.isDark) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  try {
    localStorage.setItem('markdown-shelf-theme', preset.id);
  } catch {
    // 무시
  }
}

let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let searchRequestSeq = 0;
let bookmarkJumpSeq = 0;

function applyFontSettingsToDocument(
  docPreset: FontPresetId,
  docCustomFont: string,
  docFontSize: number,
  uiPreset: FontPresetId,
  uiCustomFont: string
): void {
  const root = document.documentElement;
  root.style.setProperty('--md-font-doc', resolveFontFamily(docPreset, docCustomFont));
  root.style.setProperty('--md-font-doc-size', `${clampDocFontSize(docFontSize)}px`);
  root.style.setProperty('--md-font-ui', resolveFontFamily(uiPreset, uiCustomFont));
}

function loadStoredFontPreset(key: string): FontPresetId {
  try {
    const saved = localStorage.getItem(key);
    if (saved && isFontPresetId(saved)) {
      return saved;
    }
  } catch {
    // 무시
  }
  return DEFAULT_FONT_PRESET;
}

function loadStoredCustomFont(key: string): string {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

export const useAppStore = create<AppStoreState>((set, get) => {
  const initialTheme = loadInitialTheme();
  applyThemeToDocument(initialTheme);
  if (typeof window !== 'undefined' && window.mdApi?.syncWindowTheme) {
    void window.mdApi.syncWindowTheme(initialTheme);
  }

  const initialFontPreset = loadStoredFontPreset('markdown-shelf-font-preset');
  const initialCustomFont = loadStoredCustomFont('markdown-shelf-font-custom');
  const initialUiFontPreset = loadStoredFontPreset('markdown-shelf-ui-font-preset');
  const initialUiCustomFont = loadStoredCustomFont('markdown-shelf-ui-font-custom');
  const initialDocFontSize = loadStoredNumber(
    'markdown-shelf-doc-font-size',
    DEFAULT_DOC_FONT_SIZE,
    DOC_FONT_SIZE_MIN,
    DOC_FONT_SIZE_MAX
  );
  applyFontSettingsToDocument(
    initialFontPreset,
    initialCustomFont,
    initialDocFontSize,
    initialUiFontPreset,
    initialUiCustomFont
  );

  const commitTabs = (nextTabs: DocumentTab[], nextActiveId: string | null): void => {
    const projection = projectActiveTab(nextTabs, nextActiveId);
    set({
      tabs: nextTabs,
      activeTabId: nextActiveId,
      ...projection,
      ...(nextActiveId === null ? { tocHeadings: [] } : {})
    });
  };

  return {
    runtimeInfo: null,
    theme: initialTheme,
    sidebarTab: 'files',
    viewMode: 'viewer',

    leftPanelVisible: loadStoredBoolean('markdown-shelf-left-visible', true),
    rightPanelVisible: loadStoredBoolean('markdown-shelf-right-visible', true),
    leftPanelWidth: loadStoredNumber(
      'markdown-shelf-left-width',
      LEFT_PANEL_DEFAULT,
      LEFT_PANEL_MIN,
      LEFT_PANEL_MAX
    ),
    rightPanelWidth: loadStoredNumber(
      'markdown-shelf-right-width',
      RIGHT_PANEL_DEFAULT,
      RIGHT_PANEL_MIN,
      RIGHT_PANEL_MAX
    ),

    floatingToolbarCollapsed: loadStoredBoolean('markdown-shelf-floating-collapsed', false),
    floatingToolbarPos: loadStoredFloatingPos(),
    searchFocusTrigger: 0,
    contentWidthMode: loadStoredContentWidth(),
    fontPreset: initialFontPreset,
    customFontFamily: initialCustomFont,
    docFontSize: initialDocFontSize,
    uiFontPreset: initialUiFontPreset,
    uiCustomFontFamily: initialUiCustomFont,

    bookmarks: [],
    pendingBookmarkJump: null,

    settings: null,
    settingsModalOpen: false,
    settingsModalSection: 'appearance',
    geminiWindow: {
      open: false,
      selectedText: '',
      documentTitle: '',
      filePath: '',
      initialPrompt: ''
    },

    workspaces: [],
    activeWorkspaceId: null,
    treesByWorkspace: {},
    scanningWorkspaceIds: [],

    categories: [],
    tags: [],
    selectedCategoryId: null,
    selectedTag: null,
    searchQuery: '',
    searchResults: [],
    searchTotalCount: 0,
    searchHasMore: false,

    tabs: [],
    activeTabId: null,
    pendingCloseTabIds: [],

    activeDocument: null,
    editorContent: '',
    isDirty: false,
    hasExternalConflict: false,
    tocHeadings: [],

    selectedExportPaths: [],
    exportDialogOpen: false,
    categoryModalOpen: false,
    wslModalOpen: false,
    exportProgress: null,
    toast: null,

    initialize: async () => {
      const [runtimeInfo, workspaces, categories, tags, bookmarks, settings] = await Promise.all([
        window.mdApi.getAppInfo(),
        window.mdApi.listWorkspaces(),
        window.mdApi.listCategories(),
        window.mdApi.listTags(),
        window.mdApi.listBookmarks(),
        window.mdApi.getSettings(),
        window.mdApi.syncWindowTheme(get().theme)
      ]);

      const trees: Record<string, FileNode[]> = {};
      await Promise.all(
        workspaces.map(async (ws) => {
          trees[ws.id] = await window.mdApi.getWorkspaceTree(ws.id);
        })
      );

      set({
        runtimeInfo,
        workspaces,
        activeWorkspaceId: workspaces[0]?.id ?? null,
        treesByWorkspace: trees,
        categories,
        tags,
        bookmarks,
        settings
      });
      await get().runSearch(false);
    },

    setTheme: (themeId) => {
      applyThemeToDocument(themeId);
      set({ theme: themeId });
      void window.mdApi.syncWindowTheme(themeId);
    },

    setFontPreset: (preset) => {
      const { customFontFamily, docFontSize, uiFontPreset, uiCustomFontFamily } = get();
      applyFontSettingsToDocument(
        preset,
        customFontFamily,
        docFontSize,
        uiFontPreset,
        uiCustomFontFamily
      );
      try {
        localStorage.setItem('markdown-shelf-font-preset', preset);
      } catch {
        // 무시
      }
      set({ fontPreset: preset });
    },

    setCustomFontFamily: (family) => {
      const { fontPreset, docFontSize, uiFontPreset, uiCustomFontFamily } = get();
      applyFontSettingsToDocument(
        fontPreset,
        family,
        docFontSize,
        uiFontPreset,
        uiCustomFontFamily
      );
      try {
        localStorage.setItem('markdown-shelf-font-custom', family);
      } catch {
        // 무시
      }
      set({ customFontFamily: family });
    },

    setDocFontSize: (size) => {
      const clamped = clampDocFontSize(size);
      const { fontPreset, customFontFamily, uiFontPreset, uiCustomFontFamily } = get();
      applyFontSettingsToDocument(
        fontPreset,
        customFontFamily,
        clamped,
        uiFontPreset,
        uiCustomFontFamily
      );
      try {
        localStorage.setItem('markdown-shelf-doc-font-size', String(clamped));
      } catch {
        // 무시
      }
      set({ docFontSize: clamped });
    },

    setUiFontPreset: (preset) => {
      const { fontPreset, customFontFamily, docFontSize, uiCustomFontFamily } = get();
      applyFontSettingsToDocument(
        fontPreset,
        customFontFamily,
        docFontSize,
        preset,
        uiCustomFontFamily
      );
      try {
        localStorage.setItem('markdown-shelf-ui-font-preset', preset);
      } catch {
        // 무시
      }
      set({ uiFontPreset: preset });
    },

    setUiCustomFontFamily: (family) => {
      const { fontPreset, customFontFamily, docFontSize, uiFontPreset } = get();
      applyFontSettingsToDocument(
        fontPreset,
        customFontFamily,
        docFontSize,
        uiFontPreset,
        family
      );
      try {
        localStorage.setItem('markdown-shelf-ui-font-custom', family);
      } catch {
        // 무시
      }
      set({ uiCustomFontFamily: family });
    },

    setSidebarTab: (tab) => {
      set({ sidebarTab: tab });
      void get().runSearch(false);
    },

    setViewMode: (mode) => set({ viewMode: mode }),

    setTocHeadings: (headings) => set({ tocHeadings: headings }),

    toggleLeftPanel: () => {
      const next = !get().leftPanelVisible;
      try {
        localStorage.setItem('markdown-shelf-left-visible', String(next));
      } catch {
        // 무시
      }
      set({ leftPanelVisible: next });
    },

    toggleRightPanel: () => {
      const next = !get().rightPanelVisible;
      try {
        localStorage.setItem('markdown-shelf-right-visible', String(next));
      } catch {
        // 무시
      }
      set({ rightPanelVisible: next });
    },

    setLeftPanelWidth: (width) => {
      const clamped = Math.min(LEFT_PANEL_MAX, Math.max(LEFT_PANEL_MIN, Math.round(width)));
      try {
        localStorage.setItem('markdown-shelf-left-width', String(clamped));
      } catch {
        // 무시
      }
      set({ leftPanelWidth: clamped });
    },

    setRightPanelWidth: (width) => {
      const clamped = Math.min(RIGHT_PANEL_MAX, Math.max(RIGHT_PANEL_MIN, Math.round(width)));
      try {
        localStorage.setItem('markdown-shelf-right-width', String(clamped));
      } catch {
        // 무시
      }
      set({ rightPanelWidth: clamped });
    },

    resetLeftPanelWidth: () => get().setLeftPanelWidth(LEFT_PANEL_DEFAULT),
    resetRightPanelWidth: () => get().setRightPanelWidth(RIGHT_PANEL_DEFAULT),

    toggleFloatingToolbarCollapsed: () => {
      const next = !get().floatingToolbarCollapsed;
      try {
        localStorage.setItem('markdown-shelf-floating-collapsed', String(next));
      } catch {
        // 무시
      }
      set({ floatingToolbarCollapsed: next });
    },

    setFloatingToolbarPos: (pos) => {
      try {
        if (pos) {
          localStorage.setItem('markdown-shelf-floating-pos', JSON.stringify(pos));
        } else {
          localStorage.removeItem('markdown-shelf-floating-pos');
        }
      } catch {
        // 무시
      }
      set({ floatingToolbarPos: pos });
    },

    resetFloatingToolbarPos: () => get().setFloatingToolbarPos(null),

    focusSearchInput: () => {
      if (!get().leftPanelVisible) {
        get().toggleLeftPanel();
      }
      set((state) => ({ searchFocusTrigger: state.searchFocusTrigger + 1 }));
    },

    setContentWidthMode: (mode) => {
      try {
        localStorage.setItem('markdown-shelf-content-width', mode);
      } catch {
        // 무시
      }
      set({ contentWidthMode: mode });
    },

    cycleContentWidthMode: () => {
      const order: ContentWidthMode[] = ['narrow', 'standard', 'wide', 'full'];
      const currentIdx = order.indexOf(get().contentWidthMode);
      const next = order[(currentIdx + 1) % order.length];
      get().setContentWidthMode(next);
    },

    refreshBookmarks: async () => {
      const bookmarks = await window.mdApi.listBookmarks();
      set({ bookmarks });
    },

    createBookmark: async (req) => {
      try {
        await window.mdApi.createBookmark(req);
        await get().refreshBookmarks();
        get().showToast('info', '책갈피가 저장되었습니다.');
      } catch (err) {
        get().showToast('error', err instanceof Error ? err.message : '책갈피 저장 실패');
      }
    },

    updateBookmark: async (req) => {
      try {
        await window.mdApi.updateBookmark(req);
        await get().refreshBookmarks();
      } catch (err) {
        get().showToast('error', err instanceof Error ? err.message : '책갈피 수정 실패');
      }
    },

    deleteBookmark: async (id) => {
      try {
        await window.mdApi.deleteBookmark(id);
        await get().refreshBookmarks();
        get().showToast('info', '책갈피가 삭제되었습니다.');
      } catch (err) {
        get().showToast('error', err instanceof Error ? err.message : '책갈피 삭제 실패');
      }
    },

    jumpToBookmark: async (bookmark) => {
      const currentPath = get().activeDocument?.filePath;
      if (!currentPath || toTabId(currentPath) !== toTabId(bookmark.filePath)) {
        await get().openDocument(bookmark.filePath);
      }
      bookmarkJumpSeq += 1;
      set({ pendingBookmarkJump: { bookmark, seq: bookmarkJumpSeq } });
    },

    clearPendingBookmarkJump: () => set({ pendingBookmarkJump: null }),

    loadSettings: async () => {
      const settings = await window.mdApi.getSettings();
      set({ settings });
    },

    updateSettings: async (req) => {
      try {
        const settings = await window.mdApi.updateSettings(req);
        set({ settings });
        get().showToast('info', '설정이 저장되었습니다.');
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : '설정 저장 실패';
        get().showToast('error', msg);
        return { ok: false, error: msg };
      }
    },

    setSettingsModalOpen: (open, section) =>
      set((state) => ({
        settingsModalOpen: open,
        settingsModalSection: section ?? state.settingsModalSection
      })),

    setSettingsModalSection: (section) => set({ settingsModalSection: section }),

    openGeminiWindow: (selectedText, initialPrompt = '') => {
      const active = get().activeDocument;
      set({
        geminiWindow: {
          open: true,
          selectedText,
          documentTitle: active?.metadata.title ?? '',
          filePath: active?.filePath ?? '',
          initialPrompt
        }
      });
    },

    closeGeminiWindow: () => {
      set((state) => ({
        geminiWindow: { ...state.geminiWindow, open: false }
      }));
    },

    applyGeminiResultToActiveDoc: (mode, selectedText, aiText) => {
      const active = findTabById(get().tabs, get().activeTabId);
      if (!active) {
        get().showToast('error', '반영할 활성 문서가 없습니다.');
        return false;
      }

      const modKey = getModKeyLabel(get().runtimeInfo?.platform);
      if (mode === 'replace') {
        const res = applyReplacementToMarkdown(active.editorContent, selectedText, aiText);
        if (!res.matched) {
          get().showToast(
            'error',
            '원문에서 선택 영역을 정확히 찾지 못했습니다. "아래에 추가"를 사용해 주십시오.'
          );
          return false;
        }
        get().setTabEditorContent(active.id, res.nextContent);
        get().showToast(
          'info',
          `선택 영역을 Gemini 응답으로 대체했습니다. 확인 후 저장(${modKey}+S)하십시오.`
        );
        return true;
      }

      const res = applyFootnoteAnnotationToMarkdown(active.editorContent, selectedText, aiText);
      get().setTabEditorContent(active.id, res.nextContent);
      get().showToast(
        'info',
        res.insertedAtSelection
          ? `선택 문구가 속한 문단 아래에 부연 설명을 첨부했습니다. 확인 후 저장(${modKey}+S)하십시오.`
          : `문서 하단에 부연 설명을 첨부했습니다. 확인 후 저장(${modKey}+S)하십시오.`
      );
      return true;
    },

    pickAndAddWorkspace: async (defaultPath) => {
      try {
        const ws = await window.mdApi.pickAndAddWorkspace(defaultPath);
        if (!ws) return;
        await get().refreshAllTreesAndCatalog();
        set({ activeWorkspaceId: ws.id });
        get().showToast('info', `워크스페이스 추가됨: ${ws.name} (백그라운드 색인 중)`);
      } catch (err) {
        get().showToast('error', err instanceof Error ? err.message : '워크스페이스 추가 실패');
      }
    },

    addWorkspaceByPath: async (rootPath) => {
      try {
        const ws = await window.mdApi.addWorkspaceByPath(rootPath);
        await get().refreshAllTreesAndCatalog();
        set({ activeWorkspaceId: ws.id });
        get().showToast('info', `워크스페이스 추가됨: ${ws.name} (백그라운드 색인 중)`);
        return true;
      } catch (err) {
        get().showToast('error', err instanceof Error ? err.message : '워크스페이스 추가 실패');
        return false;
      }
    },

    removeWorkspace: async (workspaceId) => {
      try {
        await window.mdApi.removeWorkspace(workspaceId);
        const { tabs, activeTabId } = get();
        const next = removeTabsByWorkspace(tabs, activeTabId, workspaceId);
        commitTabs(next.tabs, next.activeTabId);

        await get().refreshAllTreesAndCatalog();
        const remaining = get().workspaces;
        if (get().activeWorkspaceId === workspaceId) {
          set({ activeWorkspaceId: remaining[0]?.id ?? null });
        }
        get().showToast('info', '워크스페이스가 목록에서 제거되었습니다.');
      } catch (err) {
        get().showToast('error', err instanceof Error ? err.message : '워크스페이스 제거 실패');
      }
    },

    setActiveWorkspaceId: (workspaceId) => set({ activeWorkspaceId: workspaceId }),

    refreshWorkspaceTree: async (workspaceId) => {
      const tree = await window.mdApi.getWorkspaceTree(workspaceId);
      set((state) => ({
        treesByWorkspace: { ...state.treesByWorkspace, [workspaceId]: tree }
      }));
    },

    triggerBackgroundRescan: async (workspaceId) => {
      await window.mdApi.rescanWorkspace(workspaceId);
    },

    setWorkspaceScanning: (workspaceId, scanning) => {
      set((state) => {
        const exists = state.scanningWorkspaceIds.includes(workspaceId);
        if (scanning && !exists) {
          return { scanningWorkspaceIds: [...state.scanningWorkspaceIds, workspaceId] };
        }
        if (!scanning && exists) {
          return {
            scanningWorkspaceIds: state.scanningWorkspaceIds.filter((id) => id !== workspaceId)
          };
        }
        return state;
      });
    },

    refreshAllTreesAndCatalog: async () => {
      const [workspaces, categories, tags] = await Promise.all([
        window.mdApi.listWorkspaces(),
        window.mdApi.listCategories(),
        window.mdApi.listTags()
      ]);
      const trees: Record<string, FileNode[]> = {};
      await Promise.all(
        workspaces.map(async (ws) => {
          trees[ws.id] = await window.mdApi.getWorkspaceTree(ws.id);
        })
      );
      set({ workspaces, categories, tags, treesByWorkspace: trees });
      await get().runSearch(false);
    },

    openDocument: async (filePath) => {
      const targetId = toTabId(filePath);
      const existing = findTabById(get().tabs, targetId);
      if (existing) {
        commitTabs(get().tabs, existing.id);
        return;
      }

      try {
        const doc = await window.mdApi.readDocument(filePath);
        const next = upsertTab(get().tabs, doc);
        commitTabs(next.tabs, next.activeTabId);
      } catch (err) {
        get().showToast('error', err instanceof Error ? err.message : '문서 열기 실패');
      }
    },

    activateTab: (tabId) => {
      const { tabs } = get();
      if (!findTabById(tabs, tabId)) return;
      commitTabs(tabs, tabId);
    },

    activateRelativeTab: (delta) => {
      const { tabs, activeTabId } = get();
      if (tabs.length <= 1) return;
      const idx = activeTabId ? tabs.findIndex((t) => t.id === activeTabId) : 0;
      const safeIdx = idx === -1 ? 0 : idx;
      const nextIdx = (safeIdx + delta + tabs.length) % tabs.length;
      commitTabs(tabs, tabs[nextIdx].id);
    },

    activateTabByIndex: (index) => {
      const { tabs } = get();
      if (index < 0 || index >= tabs.length) return;
      commitTabs(tabs, tabs[index].id);
    },

    requestCloseTab: (tabId) => {
      const { tabs, activeTabId } = get();
      const target = findTabById(tabs, tabId);
      if (!target) return;
      if (target.isDirty) {
        set({ pendingCloseTabIds: [tabId] });
        return;
      }
      const next = removeTabs(tabs, activeTabId, new Set([tabId]));
      commitTabs(next.tabs, next.activeTabId);
    },

    requestCloseOtherTabs: (keepTabId) => {
      const { tabs, activeTabId } = get();
      const toClose = tabs.filter((t) => t.id !== keepTabId);
      if (toClose.length === 0) return;
      const dirtyIds = toClose.filter((t) => t.isDirty).map((t) => t.id);
      if (dirtyIds.length > 0) {
        // 미수정이 아닌 탭들은 즉시 닫고 미저장 탭만 확인 모달로 전달
        const cleanIds = new Set(toClose.filter((t) => !t.isDirty).map((t) => t.id));
        const afterClean = removeTabs(tabs, activeTabId, cleanIds);
        commitTabs(afterClean.tabs, keepTabId);
        set({ pendingCloseTabIds: dirtyIds });
        return;
      }
      const next = removeTabs(tabs, activeTabId, new Set(toClose.map((t) => t.id)));
      commitTabs(next.tabs, next.activeTabId);
    },

    requestCloseAllTabs: () => {
      const { tabs, activeTabId } = get();
      if (tabs.length === 0) return;
      const dirtyIds = tabs.filter((t) => t.isDirty).map((t) => t.id);
      if (dirtyIds.length > 0) {
        const cleanIds = new Set(tabs.filter((t) => !t.isDirty).map((t) => t.id));
        const afterClean = removeTabs(tabs, activeTabId, cleanIds);
        commitTabs(afterClean.tabs, afterClean.activeTabId);
        set({ pendingCloseTabIds: dirtyIds });
        return;
      }
      commitTabs([], null);
    },

    confirmClosePendingTabs: async (saveBeforeClose) => {
      const { pendingCloseTabIds, tabs, activeTabId, geminiWindow } = get();
      if (pendingCloseTabIds.length === 0) return;

      const closingSet = new Set(pendingCloseTabIds);

      if (saveBeforeClose) {
        try {
          for (const id of pendingCloseTabIds) {
            const target = findTabById(tabs, id);
            if (target && target.isDirty) {
              const toSave = restoreOriginalLineEndings(
                target.editorContent,
                target.document.rawContent
              );
              await window.mdApi.saveDocument(target.filePath, toSave);
            }
          }
          const tags = await window.mdApi.listTags();
          set({ tags });
          await get().runSearch(false);
        } catch (err) {
          get().showToast('error', err instanceof Error ? err.message : '문서 저장 실패');
          return;
        }
      }

      const next = removeTabs(get().tabs, activeTabId, closingSet);
      const shouldCloseGemini =
        geminiWindow.open &&
        Boolean(geminiWindow.filePath) &&
        closingSet.has(toTabId(geminiWindow.filePath));
      set({
        pendingCloseTabIds: [],
        ...(shouldCloseGemini
          ? { geminiWindow: { ...geminiWindow, open: false } }
          : {})
      });
      commitTabs(next.tabs, next.activeTabId);
    },

    cancelClosePendingTabs: () => set({ pendingCloseTabIds: [] }),

    reorderTabs: (fromIndex, toIndex) => {
      const { tabs, activeTabId } = get();
      const nextTabs = reorderTabList(tabs, fromIndex, toIndex);
      commitTabs(nextTabs, activeTabId);
    },

    setTabScrollTop: (tabId, scrollTop) => {
      set((state) => ({
        tabs: state.tabs.map((t) => (t.id === tabId ? { ...t, scrollTop } : t))
      }));
    },

    setTabEditorContent: (tabId, content) => {
      const { tabs, activeTabId } = get();
      const target = findTabById(tabs, tabId);
      if (!target) return;
      const nextTabs = tabs.map((t) =>
        t.id === tabId
          ? {
              ...t,
              editorContent: content,
              isDirty: isContentModified(content, t.document.rawContent)
            }
          : t
      );
      commitTabs(nextTabs, activeTabId);
    },

    setEditorContent: (content) => {
      const { activeTabId } = get();
      if (!activeTabId) return;
      get().setTabEditorContent(activeTabId, content);
    },

    saveActiveDocument: async () => {
      const { tabs, activeTabId } = get();
      const active = findTabById(tabs, activeTabId);
      if (!active) return;
      try {
        const toSave = restoreOriginalLineEndings(
          active.editorContent,
          active.document.rawContent
        );
        const updated = await window.mdApi.saveDocument(active.filePath, toSave);
        const tags = await window.mdApi.listTags();
        const next = upsertTab(get().tabs, updated, { forceReload: true });
        set({ tags });
        commitTabs(next.tabs, next.activeTabId);
        await get().runSearch(false);
        get().showToast('info', '문서가 저장되었습니다.');
      } catch (err) {
        get().showToast('error', err instanceof Error ? err.message : '문서 저장 실패');
      }
    },

    reloadActiveDocument: async () => {
      const active = findTabById(get().tabs, get().activeTabId);
      if (!active) return;
      try {
        const doc = await window.mdApi.readDocument(active.filePath);
        const next = upsertTab(get().tabs, doc, { forceReload: true });
        commitTabs(next.tabs, next.activeTabId);
      } catch (err) {
        get().showToast('error', err instanceof Error ? err.message : '문서 다시 불러오기 실패');
      }
    },

    dismissExternalConflict: () => {
      const { tabs, activeTabId } = get();
      if (!activeTabId) return;
      const nextTabs = tabs.map((t) =>
        t.id === activeTabId ? { ...t, hasExternalConflict: false } : t
      );
      commitTabs(nextTabs, activeTabId);
    },

    handleExternalFileChanged: async (filePath) => {
      const targetId = toTabId(filePath);
      const target = findTabById(get().tabs, targetId);
      if (!target) return;

      if (target.isDirty) {
        const nextTabs = get().tabs.map((t) =>
          t.id === targetId ? { ...t, hasExternalConflict: true } : t
        );
        commitTabs(nextTabs, get().activeTabId);
        return;
      }

      try {
        const freshDoc = await window.mdApi.readDocument(target.filePath);
        const currentActiveId = get().activeTabId;
        const nextTabs = get().tabs.map((t) =>
          t.id === targetId
            ? {
                ...t,
                document: freshDoc,
                editorContent: freshDoc.rawContent,
                isDirty: false,
                hasExternalConflict: false
              }
            : t
        );
        commitTabs(nextTabs, currentActiveId);
      } catch {
        // 외부 삭제 직전 변경 이벤트 무시
      }
    },

    createEntry: async (workspaceId, parentDir, name, kind) => {
      try {
        const createdPath = await window.mdApi.createEntry({
          workspaceId,
          parentDir,
          name,
          kind
        });
        await get().refreshAllTreesAndCatalog();
        if (kind === 'file') {
          await get().openDocument(createdPath);
          set({ viewMode: 'split' });
        }
        get().showToast('info', `${kind === 'file' ? '문서' : '폴더'}가 생성되었습니다.`);
      } catch (err) {
        get().showToast('error', err instanceof Error ? err.message : '생성 실패');
      }
    },

    renameEntry: async (workspaceId, oldPath, newName) => {
      try {
        const newPath = await window.mdApi.renameEntry({ workspaceId, oldPath, newName });
        const renamed = renameTabPaths(get().tabs, get().activeTabId, oldPath, newPath);
        commitTabs(renamed.tabs, renamed.activeTabId);

        // 활성 탭이 변경 대상에 속하면 최신 메타데이터(relativePath 등) 동기화
        const active = findTabById(get().tabs, get().activeTabId);
        if (active && !active.isDirty && toTabId(active.filePath) === toTabId(newPath)) {
          const fresh = await window.mdApi.readDocument(newPath);
          const next = upsertTab(get().tabs, fresh, { forceReload: true });
          commitTabs(next.tabs, next.activeTabId);
        }

        await get().refreshAllTreesAndCatalog();
        get().showToast('info', '이름이 변경되었습니다.');
      } catch (err) {
        get().showToast('error', err instanceof Error ? err.message : '이름 변경 실패');
      }
    },

    moveEntry: async (workspaceId, sourcePath, targetDir) => {
      try {
        const movedPath = await window.mdApi.moveEntry({ workspaceId, sourcePath, targetDir });
        const renamed = renameTabPaths(get().tabs, get().activeTabId, sourcePath, movedPath);
        commitTabs(renamed.tabs, renamed.activeTabId);

        const active = findTabById(get().tabs, get().activeTabId);
        if (active && !active.isDirty && toTabId(active.filePath) === toTabId(movedPath)) {
          const fresh = await window.mdApi.readDocument(movedPath);
          const next = upsertTab(get().tabs, fresh, { forceReload: true });
          commitTabs(next.tabs, next.activeTabId);
        }

        await get().refreshAllTreesAndCatalog();
        get().showToast('info', '항목이 이동되었습니다.');
      } catch (err) {
        get().showToast('error', err instanceof Error ? err.message : '이동 실패');
      }
    },

    trashEntry: async (workspaceId, targetPath) => {
      try {
        await window.mdApi.trashEntry(workspaceId, targetPath);
        const next = removeTabsByPathPrefix(get().tabs, get().activeTabId, targetPath);
        commitTabs(next.tabs, next.activeTabId);

        set((state) => ({
          selectedExportPaths: state.selectedExportPaths.filter((p) => p !== targetPath)
        }));
        await get().refreshAllTreesAndCatalog();
        get().showToast('info', '휴지통으로 이동되었습니다.');
      } catch (err) {
        get().showToast('error', err instanceof Error ? err.message : '삭제 실패');
      }
    },

    setSearchQuery: (query) => {
      set({ searchQuery: query });
      if (searchDebounceTimer) {
        clearTimeout(searchDebounceTimer);
      }
      searchDebounceTimer = setTimeout(() => {
        void get().runSearch(false);
      }, 180);
    },

    setSelectedCategoryId: (categoryId) => {
      set({ selectedCategoryId: categoryId });
      void get().runSearch(false);
    },

    setSelectedTag: (tag) => {
      set({ selectedTag: tag });
      void get().runSearch(false);
    },

    runSearch: async (append = false) => {
      const seq = ++searchRequestSeq;
      const { sidebarTab, searchQuery, selectedCategoryId, selectedTag, searchResults } = get();
      const offset = append ? searchResults.length : 0;

      const response = await window.mdApi.searchDocuments({
        query: searchQuery.trim() || undefined,
        categoryId: sidebarTab === 'categories' ? selectedCategoryId : undefined,
        tag: sidebarTab === 'tags' ? selectedTag : undefined,
        favoritesOnly: sidebarTab === 'favorites' ? true : undefined,
        limit: SEARCH_PAGE_SIZE,
        offset
      });

      if (seq !== searchRequestSeq) {
        return;
      }

      set({
        searchResults: append ? [...searchResults, ...response.items] : response.items,
        searchTotalCount: response.totalCount,
        searchHasMore: response.hasMore
      });
    },

    loadMoreSearchResults: async () => {
      if (!get().searchHasMore) return;
      await get().runSearch(true);
    },

    createCategory: async (name, parentId, color) => {
      try {
        await window.mdApi.createCategory(name, parentId, color);
        const categories = await window.mdApi.listCategories();
        set({ categories });
        get().showToast('info', `카테고리 생성됨: ${name}`);
      } catch (err) {
        get().showToast('error', err instanceof Error ? err.message : '카테고리 생성 실패');
      }
    },

    updateCategory: async (id, name, color) => {
      try {
        await window.mdApi.updateCategory(id, name, color);
        const categories = await window.mdApi.listCategories();
        set({ categories });
      } catch (err) {
        get().showToast('error', err instanceof Error ? err.message : '카테고리 수정 실패');
      }
    },

    deleteCategory: async (id) => {
      try {
        await window.mdApi.deleteCategory(id);
        const categories = await window.mdApi.listCategories();
        const nextTabs = get().tabs.map((t) =>
          t.document.metadata.categoryId === id
            ? {
                ...t,
                document: {
                  ...t.document,
                  metadata: { ...t.document.metadata, categoryId: null }
                }
              }
            : t
        );
        commitTabs(nextTabs, get().activeTabId);
        set((state) => ({
          categories,
          selectedCategoryId: state.selectedCategoryId === id ? null : state.selectedCategoryId
        }));
        await get().runSearch(false);
      } catch (err) {
        get().showToast('error', err instanceof Error ? err.message : '카테고리 삭제 실패');
      }
    },

    setActiveDocCategory: async (categoryId) => {
      const active = findTabById(get().tabs, get().activeTabId);
      if (!active) return;
      const metadata = await window.mdApi.setDocumentCategory(
        active.document.metadata.documentId,
        categoryId
      );
      const nextTabs = get().tabs.map((t) =>
        t.id === active.id ? { ...t, document: { ...t.document, metadata } } : t
      );
      commitTabs(nextTabs, get().activeTabId);
      await get().runSearch(false);
    },

    setActiveDocTags: async (tags) => {
      const active = findTabById(get().tabs, get().activeTabId);
      if (!active) return;
      const metadata = await window.mdApi.setDocumentTags(
        active.document.metadata.documentId,
        tags
      );
      const allTags = await window.mdApi.listTags();
      const nextTabs = get().tabs.map((t) =>
        t.id === active.id ? { ...t, document: { ...t.document, metadata } } : t
      );
      set({ tags: allTags });
      commitTabs(nextTabs, get().activeTabId);
      await get().runSearch(false);
    },

    toggleActiveDocFavorite: async () => {
      const active = findTabById(get().tabs, get().activeTabId);
      if (!active) return;
      const metadata = await window.mdApi.toggleFavorite(active.document.metadata.documentId);
      const nextTabs = get().tabs.map((t) =>
        t.id === active.id ? { ...t, document: { ...t.document, metadata } } : t
      );
      commitTabs(nextTabs, get().activeTabId);
      await get().runSearch(false);
    },

    toggleExportPathSelection: (filePath) => {
      set((state) => {
        const exists = state.selectedExportPaths.includes(filePath);
        return {
          selectedExportPaths: exists
            ? state.selectedExportPaths.filter((p) => p !== filePath)
            : [...state.selectedExportPaths, filePath]
        };
      });
    },

    clearExportPathSelection: () => set({ selectedExportPaths: [] }),
    setExportDialogOpen: (open) => set({ exportDialogOpen: open }),
    setCategoryModalOpen: (open) => set({ categoryModalOpen: open }),
    setWslModalOpen: (open) => set({ wslModalOpen: open }),
    setExportProgress: (event) => set({ exportProgress: event }),

    showToast: (kind, text) => {
      set({ toast: { kind, text } });
      setTimeout(() => {
        if (get().toast?.text === text) {
          set({ toast: null });
        }
      }, 3500);
    },

    clearToast: () => set({ toast: null })
  };
});
