import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, FileText, FolderPlus, Terminal } from 'lucide-react';
import { useAppStore } from './store/useAppStore';
import { findTabById } from './store/tabState';
import { getModKeyLabel, isWindowsPlatform } from './lib/platform';
import { Sidebar } from './components/Sidebar';
import { TitleBar } from './components/TitleBar';
import { DocumentTabBar } from './components/DocumentTabBar';
import { FloatingToolbar } from './components/FloatingToolbar';
import { MarkdownViewer } from './components/MarkdownViewer';
import { RightPanel } from './components/RightPanel';
import { CategoryManagerModal } from './components/CategoryManagerModal';
import { ExportDialog } from './components/ExportDialog';
import { UnsavedTabDialog } from './components/UnsavedTabDialog';
import { SettingsModal } from './components/SettingsModal';
import { GeminiFloatingWindow } from './components/GeminiFloatingWindow';
import { WslWorkspaceModal } from './components/WslWorkspaceModal';

const LazyMarkdownEditor = lazy(() =>
  import('./components/MarkdownEditor').then((mod) => ({ default: mod.MarkdownEditor }))
);

export const App: React.FC = () => {
  const {
    initialize,
    runtimeInfo,
    tabs,
    activeTabId,
    activeDocument,
    editorContent,
    viewMode,
    leftPanelVisible,
    rightPanelVisible,
    leftPanelWidth,
    rightPanelWidth,
    setLeftPanelWidth,
    setRightPanelWidth,
    resetLeftPanelWidth,
    resetRightPanelWidth,
    toggleLeftPanel,
    toggleRightPanel,
    setViewMode,
    setTabEditorContent,
    setTabScrollTop,
    saveActiveDocument,
    pickAndAddWorkspace,
    setWslModalOpen,
    refreshWorkspaceTree,
    refreshAllTreesAndCatalog,
    setWorkspaceScanning,
    handleExternalFileChanged,
    requestCloseTab,
    activateRelativeTab,
    activateTabByIndex,
    focusSearchInput,
    setExportProgress,
    toast,
    clearToast
  } = useAppStore();

  const mainAreaRef = useRef<HTMLElement | null>(null);
  const [draggingSide, setDraggingSide] = useState<'left' | 'right' | null>(null);

  useEffect(() => {
    void initialize();

    let watchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    const pendingWorkspaceIds = new Set<string>();

    const flushWatchUpdates = (): void => {
      const ids = Array.from(pendingWorkspaceIds);
      pendingWorkspaceIds.clear();
      if (ids.length > 0) {
        void Promise.all(ids.map((id) => refreshWorkspaceTree(id))).then(() =>
          refreshAllTreesAndCatalog()
        );
      }
    };

    const unsubWatch = window.mdApi.onFileWatch((event) => {
      if (
        event.kind === 'add' ||
        event.kind === 'unlink' ||
        event.kind === 'addDir' ||
        event.kind === 'unlinkDir'
      ) {
        pendingWorkspaceIds.add(event.workspaceId);
        if (watchDebounceTimer) {
          clearTimeout(watchDebounceTimer);
        }
        watchDebounceTimer = setTimeout(flushWatchUpdates, 300);
      }

      if (event.kind === 'change') {
        void handleExternalFileChanged(event.filePath);
      }
    });

    const unsubRefresh = window.mdApi.onWorkspaceRefresh((event) => {
      setWorkspaceScanning(event.workspaceId, event.status === 'scanning');
      if (event.status === 'idle' && event.changed) {
        void refreshAllTreesAndCatalog();
      }
    });

    const unsubExport = window.mdApi.onExportProgress((progress) => {
      setExportProgress(progress);
    });

    return () => {
      if (watchDebounceTimer) {
        clearTimeout(watchDebounceTimer);
      }
      unsubWatch();
      unsubRefresh();
      unsubExport();
    };
  }, [
    initialize,
    refreshWorkspaceTree,
    refreshAllTreesAndCatalog,
    setWorkspaceScanning,
    handleExternalFileChanged,
    setExportProgress
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.ctrlKey && e.key === 'Tab') {
        if (useAppStore.getState().tabs.length > 1) {
          e.preventDefault();
          activateRelativeTab(e.shiftKey ? -1 : 1);
        }
        return;
      }

      if (
        e.metaKey &&
        e.shiftKey &&
        (e.code === 'BracketLeft' || e.code === 'BracketRight' || e.key === '{' || e.key === '}')
      ) {
        if (useAppStore.getState().tabs.length > 1) {
          e.preventDefault();
          const isPrev = e.code === 'BracketLeft' || e.key === '{';
          activateRelativeTab(isPrev ? -1 : 1);
        }
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;

      const lower = e.key.toLowerCase();
      if (lower === 's') {
        e.preventDefault();
        void saveActiveDocument();
      } else if (lower === 'e') {
        e.preventDefault();
        const current = useAppStore.getState().viewMode;
        const nextMode =
          current === 'viewer' ? 'split' : current === 'split' ? 'editor' : 'viewer';
        setViewMode(nextMode);
      } else if (lower === 'b') {
        e.preventDefault();
        toggleLeftPanel();
      } else if (e.key === '\\') {
        e.preventDefault();
        toggleRightPanel();
      } else if (lower === 'k') {
        e.preventDefault();
        focusSearchInput();
      } else if (lower === 'w') {
        const currentTabId = useAppStore.getState().activeTabId;
        if (currentTabId) {
          e.preventDefault();
          requestCloseTab(currentTabId);
        }
      } else if (e.key >= '1' && e.key <= '9') {
        const idx = Number(e.key) - 1;
        if (idx < useAppStore.getState().tabs.length) {
          e.preventDefault();
          activateTabByIndex(idx);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    saveActiveDocument,
    setViewMode,
    toggleLeftPanel,
    toggleRightPanel,
    focusSearchInput,
    requestCloseTab,
    activateRelativeTab,
    activateTabByIndex
  ]);

  const startResize = (side: 'left' | 'right', e: React.PointerEvent<HTMLDivElement>): void => {
    e.preventDefault();
    setDraggingSide(side);
    const startX = e.clientX;
    const startWidth = side === 'left' ? leftPanelWidth : rightPanelWidth;

    const handleMove = (moveEvent: PointerEvent): void => {
      const delta = moveEvent.clientX - startX;
      if (side === 'left') {
        setLeftPanelWidth(startWidth + delta);
      } else {
        setRightPanelWidth(startWidth - delta);
      }
    };

    const handleUp = (): void => {
      setDraggingSide(null);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const activeTab = findTabById(tabs, activeTabId);
  const isWindows = isWindowsPlatform(runtimeInfo?.platform);
  const modKey = getModKeyLabel(runtimeInfo?.platform);

  return (
    <div className="h-screen w-screen flex flex-col app-surface-main">
      <TitleBar />
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {leftPanelVisible && (
          <>
            <Sidebar width={leftPanelWidth} />
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="좌측 패널 너비 조정"
              data-dragging={draggingSide === 'left' ? 'true' : 'false'}
              onPointerDown={(e) => startResize('left', e)}
              onDoubleClick={resetLeftPanelWidth}
              title="드래그하여 좌측 패널 너비 조정 (더블클릭: 기본값)"
              className="app-panel-resizer"
            >
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={toggleLeftPanel}
                className="app-resizer-toggle"
                title={`좌측 패널 숨기기 (${modKey}+B)`}
                aria-label="좌측 패널 숨기기"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        )}

        <main
          ref={mainAreaRef}
          className="flex-1 min-w-0 h-full overflow-hidden app-surface-main relative flex flex-col"
        >
          {!leftPanelVisible && (
            <button
              type="button"
              onClick={toggleLeftPanel}
              className="app-edge-handle app-edge-handle-left"
              title={`좌측 패널 열기 (${modKey}+B)`}
              aria-label="좌측 패널 열기"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
          {!rightPanelVisible && (
            <button
              type="button"
              onClick={toggleRightPanel}
              className="app-edge-handle app-edge-handle-right"
              title={`우측 패널 열기 (${modKey}+\\)`}
              aria-label="우측 패널 열기"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          )}

          <DocumentTabBar />

          <div className="flex-1 min-h-0 overflow-hidden">
            {!activeDocument || !activeTab ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 pb-24 space-y-4">
                <FileText className="w-12 h-12 opacity-30" />
                <div className="space-y-1">
                  <h1 className="text-base font-semibold">
                    Markdown 문서를 선택하거나 워크스페이스 폴더를 연결하십시오
                  </h1>
                  <p className="text-xs opacity-65">
                    여러 문서를 탭으로 열어 비교·편집({modKey}+E)하거나 하단 플로팅 툴바에서
                    PDF/DOCX로 내보낼 수 있습니다.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void pickAndAddWorkspace()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                  >
                    <FolderPlus className="w-4 h-4" />
                    <span>로컬 폴더 추가</span>
                  </button>
                  {isWindows && (
                    <button
                      type="button"
                      onClick={() => setWslModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Terminal className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>WSL 폴더 추가</span>
                    </button>
                  )}
                </div>
                {runtimeInfo && (
                  <p className="text-[11px] opacity-50 pt-4">
                    v{runtimeInfo.version} · {runtimeInfo.isPortable ? 'Portable 모드' : '설치 모드'} ·
                    데이터 경로: {runtimeInfo.dataDir}
                  </p>
                )}
              </div>
            ) : viewMode === 'viewer' ? (
              <MarkdownViewer
                key={activeTab.instanceId}
                content={editorContent}
                filePath={activeDocument.filePath}
                tabId={activeTab.id}
                initialScrollTop={activeTab.scrollTop}
                onScrollChange={(scrollTop) => setTabScrollTop(activeTab.id, scrollTop)}
              />
            ) : viewMode === 'editor' ? (
              <Suspense
                fallback={
                  <div className="h-full flex items-center justify-center text-xs opacity-60">
                    편집기를 불러오는 중...
                  </div>
                }
              >
                <LazyMarkdownEditor
                  key={activeTab.instanceId}
                  tabId={activeTab.id}
                  value={editorContent}
                  onChange={(nextValue) => setTabEditorContent(activeTab.id, nextValue)}
                  onSave={() => void saveActiveDocument()}
                />
              </Suspense>
            ) : (
              <div className="h-full grid grid-cols-2 min-h-0">
                <Suspense
                  fallback={
                    <div className="h-full flex items-center justify-center text-xs opacity-60 border-r border-slate-200 dark:border-slate-800">
                      편집기를 불러오는 중...
                    </div>
                  }
                >
                  <LazyMarkdownEditor
                    key={activeTab.instanceId}
                    tabId={activeTab.id}
                    value={editorContent}
                    onChange={(nextValue) => setTabEditorContent(activeTab.id, nextValue)}
                    onSave={() => void saveActiveDocument()}
                  />
                </Suspense>
                <MarkdownViewer
                  key={activeTab.instanceId}
                  content={editorContent}
                  filePath={activeDocument.filePath}
                  tabId={activeTab.id}
                  initialScrollTop={activeTab.scrollTop}
                  onScrollChange={(scrollTop) => setTabScrollTop(activeTab.id, scrollTop)}
                />
              </div>
            )}
          </div>

          <FloatingToolbar boundsRef={mainAreaRef} />
        </main>

        {rightPanelVisible && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="우측 패널 너비 조정"
              data-dragging={draggingSide === 'right' ? 'true' : 'false'}
              onPointerDown={(e) => startResize('right', e)}
              onDoubleClick={resetRightPanelWidth}
              title="드래그하여 우측 패널 너비 조정 (더블클릭: 기본값)"
              className="app-panel-resizer"
            >
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={toggleRightPanel}
                className="app-resizer-toggle"
                title={`우측 패널 숨기기 (${modKey}+\\)`}
                aria-label="우측 패널 숨기기"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <RightPanel width={rightPanelWidth} />
          </>
        )}
      </div>

      <CategoryManagerModal />
      <ExportDialog />
      <UnsavedTabDialog />
      <SettingsModal />
      <GeminiFloatingWindow />
      <WslWorkspaceModal />

      {toast && (
        <div
          onClick={clearToast}
          className={`fixed top-4 right-4 z-50 px-4 py-2 rounded-lg shadow-lg text-xs font-medium cursor-pointer ${
            toast.kind === 'error'
              ? 'bg-red-600 text-white'
              : 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
};
