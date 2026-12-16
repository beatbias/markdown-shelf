import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  FilePlus,
  FolderPlus,
  FolderTree,
  RefreshCw,
  Search,
  Settings,
  Star,
  Tag,
  Tags,
  Terminal,
  Trash2,
  X
} from 'lucide-react';
import { isWslUncPath } from '@shared/wslPath';
import { getModKeyLabel, isWindowsPlatform } from '../lib/platform';
import { useAppStore, type SidebarTab } from '../store/useAppStore';
import { FileTree } from './FileTree';

interface SidebarProps {
  width: number;
}

export const Sidebar: React.FC<SidebarProps> = ({ width }) => {
  const {
    runtimeInfo,
    sidebarTab,
    setSidebarTab,
    workspaces,
    treesByWorkspace,
    scanningWorkspaceIds,
    categories,
    tags,
    bookmarks,
    jumpToBookmark,
    selectedCategoryId,
    setSelectedCategoryId,
    selectedTag,
    setSelectedTag,
    searchQuery,
    setSearchQuery,
    searchFocusTrigger,
    searchResults,
    searchTotalCount,
    searchHasMore,
    loadMoreSearchResults,
    activeDocument,
    openDocument,
    selectedExportPaths,
    toggleExportPathSelection,
    clearExportPathSelection,
    pickAndAddWorkspace,
    setWslModalOpen,
    removeWorkspace,
    triggerBackgroundRescan,
    createEntry,
    setCategoryModalOpen
  } = useAppStore();

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [rootCreate, setRootCreate] = useState<{
    workspaceId: string;
    rootPath: string;
    kind: 'file' | 'directory';
    name: string;
  } | null>(null);

  useEffect(() => {
    if (searchFocusTrigger > 0) {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    }
  }, [searchFocusTrigger]);

  const submitRootCreate = async (): Promise<void> => {
    if (!rootCreate) return;
    const trimmed = rootCreate.name.trim();
    if (trimmed) {
      await createEntry(rootCreate.workspaceId, rootCreate.rootPath, trimmed, rootCreate.kind);
    }
    setRootCreate(null);
  };

  const tabs: Array<{ id: SidebarTab; label: string; icon: React.ReactNode }> = [
    { id: 'files', label: '탐색', icon: <FolderTree className="w-3.5 h-3.5" /> },
    { id: 'categories', label: '카테고리', icon: <Tag className="w-3.5 h-3.5" /> },
    { id: 'tags', label: '태그', icon: <Tags className="w-3.5 h-3.5" /> },
    { id: 'favorites', label: '즐겨찾기', icon: <Star className="w-3.5 h-3.5" /> }
  ];

  const isSearching = searchQuery.trim().length > 0;
  const isWindows = isWindowsPlatform(runtimeInfo?.platform);
  const modKey = getModKeyLabel(runtimeInfo?.platform);

  const renderLoadMore = (): React.ReactNode => {
    if (!searchHasMore) return null;
    return (
      <button
        type="button"
        onClick={() => void loadMoreSearchResults()}
        className="w-full mt-2 py-1.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 hover:bg-black/5 dark:hover:bg-white/10"
      >
        더 보기 ({searchResults.length} / {searchTotalCount}건)
      </button>
    );
  };

  return (
    <aside
      style={{ width }}
      className="shrink-0 app-surface-panel flex flex-col h-full select-none"
    >
      <div className="px-2.5 pt-2.5 pb-2 border-b border-slate-200/80 dark:border-slate-800 space-y-2">
        <div className="flex items-center">
          <span className="font-bold text-xs tracking-tight text-blue-700 dark:text-blue-400">
            Markdown Shelf
          </span>
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 opacity-45 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`제목·본문·태그 검색 (${modKey}+K)`}
            className="w-full pl-8 pr-7 py-1 text-xs rounded-md border border-slate-300/80 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 opacity-50 hover:opacity-100"
              title="검색어 지우기"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-4 border-b border-slate-200/80 dark:border-slate-800 bg-black/[0.03] dark:bg-white/[0.02]">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSidebarTab(tab.id)}
            className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium border-b-2 ${
              sidebarTab === tab.id
                ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-white/60 dark:bg-white/5'
                : 'border-transparent opacity-70 hover:opacity-100'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {selectedExportPaths.length > 0 && (
        <div className="px-2.5 py-1.5 bg-blue-50 dark:bg-blue-950/60 border-b border-blue-200 dark:border-blue-900 flex items-center justify-between text-xs text-blue-700 dark:text-blue-300">
          <span>내보내기 선택: {selectedExportPaths.length}건</span>
          <button
            type="button"
            onClick={clearExportPathSelection}
            className="inline-flex items-center gap-0.5 hover:underline"
          >
            <X className="w-3 h-3" />
            해제
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-2 space-y-3">
        {isSearching ? (
          <div>
            <div className="text-[11px] font-semibold opacity-65 uppercase px-1 mb-1.5">
              검색 결과 ({searchTotalCount}건)
            </div>
            {searchResults.length === 0 ? (
              <p className="text-xs opacity-50 px-1 py-4 text-center">일치하는 문서가 없습니다.</p>
            ) : (
              <>
                <ul className="space-y-1">
                  {searchResults.map((item) => (
                    <li
                      key={item.documentId}
                      onClick={() => void openDocument(item.filePath)}
                      className={`p-2 rounded cursor-pointer border text-xs ${
                        activeDocument?.filePath === item.filePath
                          ? 'border-blue-400 bg-blue-500/10'
                          : 'border-transparent hover:bg-black/5 dark:hover:bg-white/5'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={selectedExportPaths.includes(item.filePath)}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => toggleExportPathSelection(item.filePath)}
                          className="w-3 h-3 accent-blue-600 shrink-0"
                        />
                        <span className="font-medium truncate">{item.title}</span>
                      </div>
                      <div className="text-[11px] opacity-55 truncate mt-0.5">
                        {item.relativePath}
                      </div>
                      {item.snippet && (
                        <p className="text-[11px] opacity-70 line-clamp-2 mt-1">{item.snippet}</p>
                      )}
                    </li>
                  ))}
                </ul>
                {renderLoadMore()}
              </>
            )}
          </div>
        ) : sidebarTab === 'files' ? (
          workspaces.length === 0 ? (
            <div className="text-center py-10 px-3 space-y-3">
              <p className="text-xs opacity-65">등록된 워크스페이스 폴더가 없습니다.</p>
              <div className="flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void pickAndAddWorkspace()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded bg-blue-600 text-white hover:bg-blue-700"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  <span>로컬 폴더 연결</span>
                </button>
                {isWindows && (
                  <button
                    type="button"
                    onClick={() => setWslModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Terminal className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>WSL 폴더 연결</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            workspaces.map((ws) => {
              const tree = treesByWorkspace[ws.id] ?? [];
              const isScanning = scanningWorkspaceIds.includes(ws.id);
              return (
                <div key={ws.id} className="space-y-1">
                  <div className="flex items-center justify-between px-1.5 py-1 rounded bg-black/[0.06] dark:bg-white/[0.06]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-xs font-semibold truncate" title={ws.rootPath}>
                        {ws.name}
                      </span>
                      {isWslUncPath(ws.rootPath) && (
                        <span
                          className="px-1 py-0.5 rounded text-[9px] font-mono font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300 shrink-0"
                          title="WSL 워크스페이스 (파일 삭제 차단됨)"
                        >
                          WSL
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setRootCreate({
                            workspaceId: ws.id,
                            rootPath: ws.rootPath,
                            kind: 'file',
                            name: ''
                          })
                        }
                        className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10"
                        title="루트에 새 마크다운 파일"
                      >
                        <FilePlus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setRootCreate({
                            workspaceId: ws.id,
                            rootPath: ws.rootPath,
                            kind: 'directory',
                            name: ''
                          })
                        }
                        className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10"
                        title="루트에 새 폴더"
                      >
                        <FolderPlus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void triggerBackgroundRescan(ws.id)}
                        className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10"
                        title={isScanning ? '백그라운드 색인 중...' : '백그라운드 다시 스캔'}
                      >
                        <RefreshCw className={`w-3 h-3 ${isScanning ? 'animate-spin' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void removeWorkspace(ws.id)}
                        className="p-1 rounded hover:bg-red-100 text-red-600 dark:hover:bg-red-900/40"
                        title="워크스페이스 연결 해제"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {rootCreate && rootCreate.workspaceId === ws.id && (
                    <div className="px-1">
                      <input
                        autoFocus
                        type="text"
                        value={rootCreate.name}
                        placeholder={rootCreate.kind === 'file' ? '새 문서.md' : '새 폴더명'}
                        onChange={(e) => setRootCreate({ ...rootCreate, name: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void submitRootCreate();
                          if (e.key === 'Escape') setRootCreate(null);
                        }}
                        onBlur={() => void submitRootCreate()}
                        className="w-full px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-blue-500 rounded outline-none"
                      />
                    </div>
                  )}

                  {tree.length === 0 ? (
                    <p className="text-[11px] opacity-50 px-2 py-1">
                      {isScanning ? '문서 목록 스캔 중...' : '마크다운 파일 없음'}
                    </p>
                  ) : (
                    <FileTree nodes={tree} workspaceId={ws.id} />
                  )}
                </div>
              );
            })
          )
        ) : sidebarTab === 'categories' ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold opacity-65 uppercase">카테고리</span>
              <button
                type="button"
                onClick={() => setCategoryModalOpen(true)}
                className="inline-flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 hover:underline"
              >
                <Settings className="w-3 h-3" />
                관리
              </button>
            </div>
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => setSelectedCategoryId(null)}
                className={`w-full text-left px-2 py-1.5 rounded text-xs ${
                  selectedCategoryId === null
                    ? 'bg-blue-500/15 text-blue-600 dark:text-blue-300 font-medium'
                    : 'hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                전체 문서
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategoryId(cat.id)}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs ${
                    selectedCategoryId === cat.id
                      ? 'bg-blue-500/15 text-blue-600 dark:text-blue-300 font-medium'
                      : 'hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: cat.color }}
                  />
                  <span className="truncate">{cat.name}</span>
                </button>
              ))}
            </div>

            <div className="border-t border-slate-200/80 dark:border-slate-800 pt-2">
              <div className="text-[11px] font-semibold opacity-65 px-1 mb-1">
                문서 ({searchTotalCount}건)
              </div>
              <ul className="space-y-0.5">
                {searchResults.map((doc) => (
                  <li
                    key={doc.documentId}
                    onClick={() => void openDocument(doc.filePath)}
                    className={`flex items-center gap-1.5 px-2 py-1.5 rounded text-xs cursor-pointer ${
                      activeDocument?.filePath === doc.filePath
                        ? 'bg-blue-500/15 text-blue-600 dark:text-blue-300 font-medium'
                        : 'hover:bg-black/5 dark:hover:bg-white/5'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selectedExportPaths.includes(doc.filePath)}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => toggleExportPathSelection(doc.filePath)}
                      className="w-3 h-3 accent-blue-600 shrink-0"
                    />
                    <span className="truncate">{doc.title}</span>
                  </li>
                ))}
              </ul>
              {renderLoadMore()}
            </div>
          </div>
        ) : sidebarTab === 'tags' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5 px-1">
              <button
                type="button"
                onClick={() => setSelectedTag(null)}
                className={`px-2 py-0.5 rounded-full text-[11px] border ${
                  selectedTag === null
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-300 dark:border-slate-700 hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                전체
              </button>
              {tags.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedTag(t.name)}
                  className={`px-2 py-0.5 rounded-full text-[11px] border ${
                    selectedTag === t.name
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'border-slate-300 dark:border-slate-700 hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  #{t.name} ({t.count})
                </button>
              ))}
            </div>

            <div className="border-t border-slate-200/80 dark:border-slate-800 pt-2">
              <div className="text-[11px] font-semibold opacity-65 px-1 mb-1">
                문서 ({searchTotalCount}건)
              </div>
              <ul className="space-y-0.5">
                {searchResults.map((doc) => (
                  <li
                    key={doc.documentId}
                    onClick={() => void openDocument(doc.filePath)}
                    className={`flex items-center gap-1.5 px-2 py-1.5 rounded text-xs cursor-pointer ${
                      activeDocument?.filePath === doc.filePath
                        ? 'bg-blue-500/15 text-blue-600 dark:text-blue-300 font-medium'
                        : 'hover:bg-black/5 dark:hover:bg-white/5'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selectedExportPaths.includes(doc.filePath)}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => toggleExportPathSelection(doc.filePath)}
                      className="w-3 h-3 accent-blue-600 shrink-0"
                    />
                    <span className="truncate">{doc.title}</span>
                  </li>
                ))}
              </ul>
              {renderLoadMore()}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1">
              <div className="text-[11px] font-semibold opacity-65 px-1 mb-1">
                즐겨찾기 문서 ({searchTotalCount}건)
              </div>
              {searchResults.length === 0 ? (
                <p className="text-xs opacity-50 px-2 py-3 text-center">
                  즐겨찾기로 지정된 문서가 없습니다.
                </p>
              ) : (
                <>
                  <ul className="space-y-0.5">
                    {searchResults.map((doc) => (
                      <li
                        key={doc.documentId}
                        onClick={() => void openDocument(doc.filePath)}
                        className={`flex items-center gap-1.5 px-2 py-1.5 rounded text-xs cursor-pointer ${
                          activeDocument?.filePath === doc.filePath
                            ? 'bg-blue-500/15 text-blue-600 dark:text-blue-300 font-medium'
                            : 'hover:bg-black/5 dark:hover:bg-white/5'
                        }`}
                      >
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400 shrink-0" />
                        <span className="truncate">{doc.title}</span>
                      </li>
                    ))}
                  </ul>
                  {renderLoadMore()}
                </>
              )}
            </div>

            <div className="border-t border-slate-200/80 dark:border-slate-800 pt-3 space-y-1.5">
              <div className="text-[11px] font-semibold opacity-65 px-1 flex items-center gap-1">
                <Bookmark className="w-3 h-3 text-amber-500" />
                <span>전체 위치 책갈피 ({bookmarks.length}건)</span>
              </div>
              {bookmarks.length === 0 ? (
                <p className="text-[11px] opacity-50 px-2 py-2 text-center">
                  저장된 위치 책갈피가 없습니다.
                </p>
              ) : (
                <ul className="space-y-1">
                  {bookmarks.map((b) => (
                    <li
                      key={b.id}
                      onClick={() => void jumpToBookmark(b)}
                      className="p-2 rounded border border-transparent hover:border-blue-400/60 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer text-xs space-y-0.5"
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: b.color }}
                        />
                        <span className="font-medium truncate">
                          {b.note || b.headingText || b.quoteText}
                        </span>
                      </div>
                      <div className="text-[10px] opacity-55 truncate">{b.documentTitle}</div>
                      {b.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {b.tags.map((t) => (
                            <span
                              key={t}
                              className="text-[10px] px-1.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
                            >
                              #{t}
                            </span>
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
