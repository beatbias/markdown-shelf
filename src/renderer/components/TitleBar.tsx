import React from 'react';
import { PanelLeft, PanelRight, Settings } from 'lucide-react';
import { getModKeyLabel, isMacPlatform, isWindowsPlatform } from '../lib/platform';
import { useAppStore } from '../store/useAppStore';

export const TitleBar: React.FC = () => {
  const {
    runtimeInfo,
    workspaces,
    activeDocument,
    isDirty,
    leftPanelVisible,
    rightPanelVisible,
    toggleLeftPanel,
    toggleRightPanel,
    settingsModalOpen,
    exportDialogOpen,
    categoryModalOpen,
    wslModalOpen,
    pendingCloseTabIds,
    setSettingsModalOpen
  } = useAppStore();

  const isMac = isMacPlatform(runtimeInfo?.platform);
  const isWindows = isWindowsPlatform(runtimeInfo?.platform);
  const modKey = getModKeyLabel(runtimeInfo?.platform);

  const hasModalOverlay =
    settingsModalOpen ||
    exportDialogOpen ||
    categoryModalOpen ||
    wslModalOpen ||
    pendingCloseTabIds.length > 0;

  const activeWorkspaceName = activeDocument
    ? workspaces.find((ws) => ws.id === activeDocument.workspaceId)?.name ?? null
    : null;

  return (
    <header
      data-drag-disabled={hasModalOverlay ? 'true' : 'false'}
      className={`app-titlebar shrink-0 flex items-center justify-between select-none ${
        isMac ? 'pl-[78px] pr-2.5' : isWindows ? 'pl-2.5 pr-[140px]' : 'px-2.5'
      }`}
    >
      {/* 좌측: 앱 심볼(비-macOS) + 좌측 패널 토글 */}
      <div className="app-titlebar-no-drag flex items-center gap-1.5 shrink-0">
        {!isMac && (
          <div
            className="inline-flex items-center justify-center px-1.5 h-5 rounded text-[10px] font-extrabold tracking-tight border mr-0.5"
            style={{
              borderColor: 'var(--md-border)',
              color: 'var(--md-accent)',
              backgroundColor: 'var(--md-bg-elevated)'
            }}
            aria-hidden="true"
          >
            M↓
          </div>
        )}
        <button
          type="button"
          data-active={leftPanelVisible ? 'true' : 'false'}
          onClick={toggleLeftPanel}
          className="app-titlebar-btn"
          title={
            leftPanelVisible
              ? `좌측 패널 숨기기 (${modKey}+B)`
              : `좌측 패널 열기 (${modKey}+B)`
          }
          aria-label="좌측 탐색 패널 토글"
        >
          <PanelLeft className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* 중앙: 활성 문서 경로·제목 또는 프로그램명 (창 드래그 투과) */}
      <div className="flex-1 min-w-0 flex items-center justify-center px-3 pointer-events-none">
        {activeDocument ? (
          <div className="inline-flex items-center gap-1.5 min-w-0 max-w-[65%] text-xs">
            {activeWorkspaceName && (
              <>
                <span className="truncate max-w-[160px] opacity-55">{activeWorkspaceName}</span>
                <span className="opacity-35">/</span>
              </>
            )}
            <span className="font-medium truncate opacity-90">
              {activeDocument.metadata.title}
            </span>
            {isDirty && (
              <span
                className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0"
                aria-label="미저장 변경사항 있음"
              />
            )}
          </div>
        ) : (
          <span className="text-xs font-semibold tracking-tight opacity-75 truncate">
            Markdown Shelf
          </span>
        )}
      </div>

      {/* 우측: 우측 패널 토글 + 환경 설정 */}
      <div className="app-titlebar-no-drag flex items-center gap-1 shrink-0">
        <button
          type="button"
          data-active={rightPanelVisible ? 'true' : 'false'}
          onClick={toggleRightPanel}
          className="app-titlebar-btn"
          title={
            rightPanelVisible
              ? `우측 패널 숨기기 (${modKey}+\\)`
              : `우측 패널 열기 (${modKey}+\\)`
          }
          aria-label="우측 목차·책갈피 패널 토글"
        >
          <PanelRight className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setSettingsModalOpen(true)}
          className="app-titlebar-btn"
          title="환경 설정"
          aria-label="환경 설정"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
};
