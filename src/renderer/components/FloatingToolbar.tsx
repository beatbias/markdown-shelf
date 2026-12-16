import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Columns2,
  Download,
  FolderPlus,
  GripVertical,
  Minimize2,
  MoveHorizontal,
  Palette,
  Pencil,
  Save,
  Search,
  Settings,
  SlidersHorizontal,
  Star,
  Terminal
} from 'lucide-react';
import { getThemePreset, THEME_PRESETS } from '../lib/themes';
import { getModKeyLabel, isWindowsPlatform } from '../lib/platform';
import {
  CONTENT_WIDTH_CONFIG,
  useAppStore,
  type ContentWidthMode
} from '../store/useAppStore';

interface FloatingToolbarProps {
  boundsRef: React.RefObject<HTMLElement | null>;
}

export const FloatingToolbar: React.FC<FloatingToolbarProps> = ({ boundsRef }) => {
  const {
    runtimeInfo,
    theme,
    setTheme,
    viewMode,
    setViewMode,
    activeDocument,
    isDirty,
    saveActiveDocument,
    toggleActiveDocFavorite,
    selectedExportPaths,
    setExportDialogOpen,
    pickAndAddWorkspace,
    setWslModalOpen,
    focusSearchInput,
    floatingToolbarCollapsed,
    floatingToolbarPos,
    toggleFloatingToolbarCollapsed,
    setFloatingToolbarPos,
    resetFloatingToolbarPos,
    contentWidthMode,
    setContentWidthMode,
    setSettingsModalOpen
  } = useAppStore();

  const barRef = useRef<HTMLDivElement | null>(null);
  const addMenuRef = useRef<HTMLDivElement | null>(null);
  const themeMenuRef = useRef<HTMLDivElement | null>(null);
  const widthMenuRef = useRef<HTMLDivElement | null>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [widthMenuOpen, setWidthMenuOpen] = useState(false);
  const [openMenuDownward, setOpenMenuDownward] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    if (!addMenuOpen && !themeMenuOpen && !widthMenuOpen) return;
    const handleOutside = (e: MouseEvent): void => {
      const target = e.target as Node;
      if (addMenuOpen && addMenuRef.current && !addMenuRef.current.contains(target)) {
        setAddMenuOpen(false);
      }
      if (themeMenuOpen && themeMenuRef.current && !themeMenuRef.current.contains(target)) {
        setThemeMenuOpen(false);
      }
      if (widthMenuOpen && widthMenuRef.current && !widthMenuRef.current.contains(target)) {
        setWidthMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [addMenuOpen, themeMenuOpen, widthMenuOpen]);

  // 창 크기 조정 시 커스텀 좌표가 작업 영역 밖으로 나가지 않도록 보정
  useEffect(() => {
    if (!floatingToolbarPos) return;
    const clampToBounds = (): void => {
      const bounds = boundsRef.current?.getBoundingClientRect();
      const bar = barRef.current?.getBoundingClientRect();
      if (!bounds || !bar) return;
      const maxX = Math.max(8, bounds.width - bar.width - 8);
      const maxY = Math.max(8, bounds.height - bar.height - 8);
      const nextX = Math.min(maxX, Math.max(8, floatingToolbarPos.x));
      const nextY = Math.min(maxY, Math.max(8, floatingToolbarPos.y));
      if (nextX !== floatingToolbarPos.x || nextY !== floatingToolbarPos.y) {
        setFloatingToolbarPos({ x: nextX, y: nextY });
      }
    };
    window.addEventListener('resize', clampToBounds);
    return () => window.removeEventListener('resize', clampToBounds);
  }, [boundsRef, floatingToolbarPos, setFloatingToolbarPos]);

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return;
    const bounds = boundsRef.current?.getBoundingClientRect();
    const bar = barRef.current?.getBoundingClientRect();
    if (!bounds || !bar) return;

    e.preventDefault();
    setIsDragging(true);

    const startPointerX = e.clientX;
    const startPointerY = e.clientY;
    const originX = bar.left - bounds.left;
    const originY = bar.top - bounds.top;

    const handleMove = (moveEvent: PointerEvent): void => {
      const maxX = Math.max(8, bounds.width - bar.width - 8);
      const maxY = Math.max(8, bounds.height - bar.height - 8);
      const nextX = Math.min(maxX, Math.max(8, originX + (moveEvent.clientX - startPointerX)));
      const nextY = Math.min(maxY, Math.max(8, originY + (moveEvent.clientY - startPointerY)));
      setFloatingToolbarPos({ x: Math.round(nextX), y: Math.round(nextY) });
    };

    const handleUp = (): void => {
      setIsDragging(false);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const handleToggleAddMenu = (): void => {
    if (!addMenuOpen && barRef.current) {
      const rect = barRef.current.getBoundingClientRect();
      setOpenMenuDownward(rect.top < window.innerHeight * 0.45);
    }
    setThemeMenuOpen(false);
    setWidthMenuOpen(false);
    setAddMenuOpen((prev) => !prev);
  };

  const handleToggleThemeMenu = (): void => {
    if (!themeMenuOpen && barRef.current) {
      const rect = barRef.current.getBoundingClientRect();
      setOpenMenuDownward(rect.top < window.innerHeight * 0.45);
    }
    setAddMenuOpen(false);
    setWidthMenuOpen(false);
    setThemeMenuOpen((prev) => !prev);
  };

  const handleToggleWidthMenu = (): void => {
    if (!widthMenuOpen && barRef.current) {
      const rect = barRef.current.getBoundingClientRect();
      setOpenMenuDownward(rect.top < window.innerHeight * 0.45);
    }
    setAddMenuOpen(false);
    setThemeMenuOpen(false);
    setWidthMenuOpen((prev) => !prev);
  };

  const widthModes: ContentWidthMode[] = ['narrow', 'standard', 'wide', 'full'];

  const currentThemePreset = getThemePreset(theme);
  const exportCount = selectedExportPaths.length;
  const isWindows = isWindowsPlatform(runtimeInfo?.platform);
  const modKey = getModKeyLabel(runtimeInfo?.platform);

  if (floatingToolbarCollapsed) {
    return (
      <button
        type="button"
        onClick={toggleFloatingToolbarCollapsed}
        className="app-floating-toolbar fixed-like absolute bottom-4 right-5 z-30 inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-medium shadow-lg select-none"
        title="플로팅 도구 모음 펼치기"
      >
        <SlidersHorizontal className="w-3.5 h-3.5" />
        <span>도구</span>
      </button>
    );
  }

  const positionStyle: React.CSSProperties = floatingToolbarPos
    ? {
        left: `${floatingToolbarPos.x}px`,
        top: `${floatingToolbarPos.y}px`
      }
    : {
        left: '0px',
        right: '0px',
        bottom: '16px',
        marginLeft: 'auto',
        marginRight: 'auto'
      };

  return (
    <div
      ref={barRef}
      style={positionStyle}
      role="toolbar"
      aria-label="플로팅 기능 툴바"
      className={`app-floating-toolbar absolute z-30 flex flex-nowrap items-center gap-1 px-2 py-1.5 rounded-2xl shadow-xl select-none w-max whitespace-nowrap ${
        isDragging ? 'cursor-grabbing ring-2 ring-blue-500/60' : ''
      }`}
    >
      <div
        onPointerDown={handleDragStart}
        onDoubleClick={resetFloatingToolbarPos}
        className="px-1 py-1 rounded cursor-grab active:cursor-grabbing opacity-55 hover:opacity-100 shrink-0"
        title="드래그하여 위치 이동 (더블클릭: 하단 중앙 초기화)"
      >
        <GripVertical className="w-3.5 h-3.5" />
      </div>

      <div className="relative shrink-0" ref={addMenuRef}>
        <button
          type="button"
          onClick={() => {
            if (isWindows) {
              handleToggleAddMenu();
            } else {
              void pickAndAddWorkspace();
            }
          }}
          className="app-floating-btn"
          title={isWindows ? '로컬 또는 WSL 폴더를 워크스페이스로 추가' : '로컬 폴더를 워크스페이스로 추가'}
        >
          <FolderPlus className="w-3.5 h-3.5 shrink-0" />
          <span>폴더 추가</span>
        </button>

        {isWindows && addMenuOpen && (
          <div
            className={`absolute left-0 w-44 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-xl py-1 z-50 ${
              openMenuDownward ? 'top-full mt-2' : 'bottom-full mb-2'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setAddMenuOpen(false);
                void pickAndAddWorkspace();
              }}
              className="w-full px-3 py-1.5 text-xs flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <FolderPlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>로컬 폴더 추가</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAddMenuOpen(false);
                setWslModalOpen(true);
              }}
              className="w-full px-3 py-1.5 text-xs flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Terminal className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>WSL 폴더 추가</span>
            </button>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={focusSearchInput}
        className="app-floating-btn"
        title={`문서 검색 (${modKey}+K)`}
      >
        <Search className="w-3.5 h-3.5 shrink-0" />
        <span>검색</span>
      </button>

      <span className="app-floating-sep" aria-hidden="true" />

      <div className="inline-flex shrink-0 rounded-xl p-0.5 bg-black/[0.06] dark:bg-white/[0.08]">
        <button
          type="button"
          onClick={() => setViewMode('viewer')}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
            viewMode === 'viewer'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'opacity-75 hover:opacity-100'
          }`}
          title="렌더링 뷰어 모드"
        >
          <BookOpen className="w-3.5 h-3.5 shrink-0" />
          <span>뷰어</span>
        </button>
        <button
          type="button"
          onClick={() => setViewMode('split')}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
            viewMode === 'split'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'opacity-75 hover:opacity-100'
          }`}
          title={`분할 편집 모드 (${modKey}+E)`}
        >
          <Columns2 className="w-3.5 h-3.5 shrink-0" />
          <span>분할 편집</span>
        </button>
        <button
          type="button"
          onClick={() => setViewMode('editor')}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
            viewMode === 'editor'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'opacity-75 hover:opacity-100'
          }`}
          title={`원문 편집 모드 (${modKey}+E)`}
        >
          <Pencil className="w-3.5 h-3.5 shrink-0" />
          <span>편집</span>
        </button>
      </div>

      {activeDocument && (viewMode !== 'viewer' || isDirty) && (
        <button
          type="button"
          disabled={!isDirty}
          onClick={() => void saveActiveDocument()}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-35 whitespace-nowrap shrink-0 transition-colors"
          title={`현재 문서 저장 (${modKey}+S)`}
        >
          <Save className="w-3.5 h-3.5 shrink-0" />
          <span>저장</span>
        </button>
      )}

      {activeDocument && (
        <button
          type="button"
          onClick={() => void toggleActiveDocFavorite()}
          className="app-floating-btn"
          title={activeDocument.metadata.isFavorite ? '즐겨찾기 해제' : '즐겨찾기 추가'}
        >
          <Star
            className={`w-3.5 h-3.5 shrink-0 ${
              activeDocument.metadata.isFavorite
                ? 'fill-amber-400 text-amber-400'
                : 'opacity-70'
            }`}
          />
        </button>
      )}

      <button
        type="button"
        disabled={!activeDocument && exportCount === 0}
        onClick={() => setExportDialogOpen(true)}
        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-35 whitespace-nowrap shrink-0 transition-colors"
        title="PDF / DOCX 내보내기"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{exportCount > 0 ? `내보내기 (${exportCount})` : '내보내기'}</span>
      </button>

      <span className="app-floating-sep" aria-hidden="true" />

      <div className="relative shrink-0" ref={widthMenuRef}>
        <button
          type="button"
          onClick={handleToggleWidthMenu}
          className="app-floating-btn"
          title={`컨텐츠 표시 너비: ${CONTENT_WIDTH_CONFIG[contentWidthMode].label}`}
        >
          <MoveHorizontal className="w-3.5 h-3.5 shrink-0" />
          <span>{CONTENT_WIDTH_CONFIG[contentWidthMode].shortLabel}</span>
        </button>

        {widthMenuOpen && (
          <div
            className={`absolute right-0 w-44 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-xl py-1 z-50 ${
              openMenuDownward ? 'top-full mt-2' : 'bottom-full mb-2'
            }`}
          >
            <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-400">
              컨텐츠 표시 너비
            </div>
            {widthModes.map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setContentWidthMode(mode);
                  setWidthMenuOpen(false);
                }}
                className="w-full px-2.5 py-1.5 text-xs flex items-center justify-between hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <span>{CONTENT_WIDTH_CONFIG[mode].label}</span>
                {contentWidthMode === mode && <Check className="w-3.5 h-3.5 text-blue-600" />}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="relative shrink-0" ref={themeMenuRef}>
        <button
          type="button"
          onClick={handleToggleThemeMenu}
          className="app-floating-btn"
          title="테마 선택"
        >
          <Palette className="w-3.5 h-3.5 shrink-0" />
          <span>{currentThemePreset.label}</span>
        </button>

        {themeMenuOpen && (
          <div
            className={`absolute right-0 w-44 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-xl py-1 z-50 ${
              openMenuDownward ? 'top-full mt-2' : 'bottom-full mb-2'
            }`}
          >
            <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-400">테마 선택</div>
            {THEME_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setTheme(preset.id);
                  setThemeMenuOpen(false);
                }}
                className="w-full px-2.5 py-1.5 text-xs flex items-center justify-between hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <span className="flex items-center gap-2">
                  <span
                    className="w-4 h-4 rounded-full border border-slate-400/50 inline-flex items-center justify-center shrink-0"
                    style={{ backgroundColor: preset.previewBg }}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: preset.previewAccent }}
                    />
                  </span>
                  <span>{preset.label}</span>
                </span>
                {theme === preset.id && <Check className="w-3.5 h-3.5 text-blue-600" />}
              </button>
            ))}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => setSettingsModalOpen(true)}
        className="app-floating-btn"
        title="환경 설정 (Gemini API Key · 표시 너비)"
        aria-label="환경 설정"
      >
        <Settings className="w-3.5 h-3.5 shrink-0" />
      </button>

      <button
        type="button"
        onClick={toggleFloatingToolbarCollapsed}
        className="app-floating-btn"
        title="플로팅 툴바 접기"
        aria-label="플로팅 툴바 접기"
      >
        <Minimize2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
