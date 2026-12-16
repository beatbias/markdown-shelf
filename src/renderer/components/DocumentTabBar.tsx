import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, FileText, MoreHorizontal, Star, X } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { getModKeyLabel } from '../lib/platform';

export const DocumentTabBar: React.FC = () => {
  const {
    runtimeInfo,
    tabs,
    activeTabId,
    activateTab,
    requestCloseTab,
    requestCloseOtherTabs,
    requestCloseAllTabs,
    reorderTabs
  } = useAppStore();

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent): void => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  useEffect(() => {
    if (!activeTabId || !scrollerRef.current) return;
    const activeEl = scrollerRef.current.querySelector<HTMLElement>('[data-active="true"]');
    if (activeEl) {
      activeEl.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
    }
  }, [activeTabId]);

  if (tabs.length === 0) {
    return null;
  }

  const modKey = getModKeyLabel(runtimeInfo?.platform);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>): void => {
    const el = scrollerRef.current;
    if (!el || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    if (el.scrollWidth > el.clientWidth) {
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    }
  };

  return (
    <div className="app-tabbar h-10 flex items-end justify-between px-2 pt-1.5 select-none shrink-0 gap-1">
      <div
        ref={scrollerRef}
        onWheel={handleWheel}
        role="tablist"
        aria-label="열린 문서 탭"
        className="flex-1 flex items-end overflow-x-auto overflow-y-hidden min-w-0 app-tabbar-scroller"
      >
        {tabs.map((tab, idx) => {
          const isActive = tab.id === activeTabId;
          const nextIsActive = tabs[idx + 1]?.id === activeTabId;
          const showDivider = !isActive && !nextIsActive && idx < tabs.length - 1;
          const isDropTarget =
            dropTargetIndex === idx && dragIndex !== null && dragIndex !== idx;

          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              data-active={isActive ? 'true' : 'false'}
              data-drop-target={isDropTarget ? 'true' : 'false'}
              draggable
              onDragStart={(e) => {
                setDragIndex(idx);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', String(idx));
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dropTargetIndex !== idx) {
                  setDropTargetIndex(idx);
                }
              }}
              onDragLeave={() => {
                if (dropTargetIndex === idx) {
                  setDropTargetIndex(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIndex !== null && dragIndex !== idx) {
                  reorderTabs(dragIndex, idx);
                }
                setDragIndex(null);
                setDropTargetIndex(null);
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setDropTargetIndex(null);
              }}
              onClick={() => activateTab(tab.id)}
              onAuxClick={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  requestCloseTab(tab.id);
                }
              }}
              title={`${tab.document.metadata.relativePath}${tab.isDirty ? ' (미저장)' : ''}`}
              className={`app-tab-item group relative flex items-center gap-1.5 h-[33px] px-3 min-w-[120px] max-w-[216px] cursor-pointer text-xs shrink-0 ${
                dragIndex === idx ? 'opacity-45' : ''
              }`}
            >
              {isActive && <span className="app-tab-accent-bar" aria-hidden="true" />}

              {tab.hasExternalConflict ? (
                <AlertTriangle
                  className="w-3.5 h-3.5 text-amber-500 shrink-0"
                  aria-label="외부 변경 충돌"
                />
              ) : (
                <FileText
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isActive ? 'app-tab-icon-active' : 'opacity-55'
                  }`}
                />
              )}

              <span className="truncate flex-1 leading-none">
                {tab.document.metadata.title}
              </span>

              {tab.document.metadata.isFavorite && (
                <Star className="w-3 h-3 fill-amber-400 text-amber-400 shrink-0" />
              )}

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  requestCloseTab(tab.id);
                }}
                className="app-tab-close-btn w-4 h-4 rounded flex items-center justify-center shrink-0"
                title={`탭 닫기 (${modKey}+W)`}
                aria-label={`${tab.document.metadata.title} 탭 닫기`}
              >
                {tab.isDirty ? (
                  <>
                    <span className="w-2 h-2 rounded-full bg-amber-500 group-hover:hidden" />
                    <X className="w-3 h-3 hidden group-hover:block" />
                  </>
                ) : (
                  <X
                    className={`w-3 h-3 ${
                      isActive ? 'opacity-70 group-hover:opacity-100' : 'opacity-0 group-hover:opacity-80'
                    }`}
                  />
                )}
              </button>

              {showDivider && <span className="app-tab-divider" aria-hidden="true" />}
            </div>
          );
        })}
      </div>

      <div className="relative flex items-center pb-1 shrink-0" ref={menuRef}>
        <span className="text-[10px] font-mono opacity-55 px-1.5" title="열린 문서 수">
          {tabs.length}
        </span>
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 opacity-70 hover:opacity-100"
          title="탭 관리 메뉴"
          aria-label="탭 관리 메뉴"
        >
          <MoreHorizontal className="w-3.5 h-3.5" />
        </button>

        {menuOpen && (
          <div className="absolute right-0 top-full mt-1 w-44 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-lg py-1 z-50 text-xs">
            <button
              type="button"
              disabled={!activeTabId || tabs.length <= 1}
              onClick={() => {
                if (activeTabId) requestCloseOtherTabs(activeTabId);
                setMenuOpen(false);
              }}
              className="w-full text-left px-3 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              다른 탭 모두 닫기
            </button>
            <button
              type="button"
              onClick={() => {
                requestCloseAllTabs();
                setMenuOpen(false);
              }}
              className="w-full text-left px-3 py-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
            >
              모든 탭 닫기
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
