import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkPlus,
  ListTree,
  Plus,
  SlidersHorizontal,
  Star,
  Trash2,
  X
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

interface RightPanelProps {
  width: number;
}

export const RightPanel: React.FC<RightPanelProps> = ({ width }) => {
  const {
    activeDocument,
    tocHeadings,
    categories,
    bookmarks,
    createBookmark,
    deleteBookmark,
    jumpToBookmark,
    setActiveDocCategory,
    setActiveDocTags,
    toggleActiveDocFavorite,
    setCategoryModalOpen
  } = useAppStore();

  const [tab, setTab] = useState<'toc' | 'bookmarks' | 'meta'>('toc');
  const [newTagInput, setNewTagInput] = useState('');
  const [bookmarkFilter, setBookmarkFilter] = useState('');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickNote, setQuickNote] = useState('');
  const [quickTags, setQuickTags] = useState('');

  const activeDocId = activeDocument?.metadata.documentId;
  const docBookmarks = useMemo(() => {
    if (!activeDocId) return [];
    const filterLower = bookmarkFilter.trim().toLowerCase();
    return bookmarks.filter((b) => {
      if (b.documentId !== activeDocId) return false;
      if (!filterLower) return true;
      return (
        b.note.toLowerCase().includes(filterLower) ||
        b.quoteText.toLowerCase().includes(filterLower) ||
        (b.headingText ?? '').toLowerCase().includes(filterLower) ||
        b.tags.some((t) => t.toLowerCase().includes(filterLower))
      );
    });
  }, [bookmarks, activeDocId, bookmarkFilter]);

  if (!activeDocument) {
    return (
      <aside style={{ width }} className="shrink-0 app-surface-panel p-4 text-xs opacity-60">
        문서를 선택하면 목차, 책갈피 및 분류 정보가 표시됩니다.
      </aside>
    );
  }

  const meta = activeDocument.metadata;
  const fmTagSet = new Set(meta.frontmatterTags.map((t) => t.toLowerCase()));

  const handleAddTag = async (): Promise<void> => {
    const trimmed = newTagInput.trim();
    if (!trimmed) return;
    const next = Array.from(new Set([...meta.tags, trimmed]));
    await setActiveDocTags(next);
    setNewTagInput('');
  };

  const handleRemoveTag = async (tagToRemove: string): Promise<void> => {
    if (fmTagSet.has(tagToRemove.toLowerCase())) {
      return;
    }
    const next = meta.tags.filter((t) => t !== tagToRemove);
    await setActiveDocTags(next);
  };

  const scrollToHeading = (headingId: string): void => {
    const target = document.getElementById(headingId);
    if (!target) return;

    const scrollContainer = target.closest<HTMLElement>('[data-md-viewer-scroll="true"]');
    if (scrollContainer) {
      const containerRect = scrollContainer.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const destination = scrollContainer.scrollTop + (targetRect.top - containerRect.top) - 16;
      scrollContainer.scrollTo({
        top: Math.max(0, destination),
        behavior: 'smooth'
      });
      return;
    }
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleQuickAddCurrentPosition = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const scrollEl = document.querySelector<HTMLElement>('[data-md-viewer-scroll="true"]');
    let scrollRatio = 0;
    let headingId: string | null = null;
    let headingText: string | null = null;

    if (scrollEl) {
      const maxScroll = Math.max(1, scrollEl.scrollHeight - scrollEl.clientHeight);
      scrollRatio = Math.max(0, Math.min(1, scrollEl.scrollTop / maxScroll));
      const containerTop = scrollEl.getBoundingClientRect().top;
      const headings = Array.from(scrollEl.querySelectorAll<HTMLElement>('h1, h2, h3, h4'));
      let nearest: HTMLElement | null = null;
      for (const h of headings) {
        if (h.getBoundingClientRect().top <= containerTop + 80) {
          nearest = h;
        } else {
          break;
        }
      }
      if (nearest) {
        headingId = nearest.id || null;
        headingText = nearest.textContent?.trim() || null;
      }
    }

    const tags = quickTags
      .split(/[,#\s]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    await createBookmark({
      documentId: meta.documentId,
      quoteText: headingText || quickNote.trim() || `${Math.round(scrollRatio * 100)}% 위치`,
      headingId,
      headingText,
      scrollRatio,
      note: quickNote,
      tags
    });
    setQuickNote('');
    setQuickTags('');
    setQuickAddOpen(false);
  };

  return (
    <aside
      style={{ width }}
      className="shrink-0 app-surface-panel flex flex-col h-full select-none"
    >
      <div className="grid grid-cols-3 border-b border-slate-200/80 dark:border-slate-800 bg-black/[0.03] dark:bg-white/[0.02]">
        <button
          type="button"
          onClick={() => setTab('toc')}
          className={`flex items-center justify-center gap-1 py-2 text-[11px] font-medium border-b-2 ${
            tab === 'toc'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-white/60 dark:bg-white/5'
              : 'border-transparent opacity-70 hover:opacity-100'
          }`}
        >
          <ListTree className="w-3.5 h-3.5" />
          <span>목차</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('bookmarks')}
          className={`flex items-center justify-center gap-1 py-2 text-[11px] font-medium border-b-2 ${
            tab === 'bookmarks'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-white/60 dark:bg-white/5'
              : 'border-transparent opacity-70 hover:opacity-100'
          }`}
        >
          <Bookmark className="w-3.5 h-3.5" />
          <span>책갈피{docBookmarks.length > 0 ? ` (${docBookmarks.length})` : ''}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('meta')}
          className={`flex items-center justify-center gap-1 py-2 text-[11px] font-medium border-b-2 ${
            tab === 'meta'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-white/60 dark:bg-white/5'
              : 'border-transparent opacity-70 hover:opacity-100'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>분류</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {tab === 'toc' ? (
          tocHeadings.length === 0 ? (
            <p className="text-xs opacity-50">문서에 헤딩(H1~H4)이 없습니다.</p>
          ) : (
            <nav className="space-y-1">
              {tocHeadings.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => scrollToHeading(h.id)}
                  style={{ paddingLeft: `${(h.level - 1) * 12 + 4}px` }}
                  className="block w-full text-left py-1 pr-2 rounded text-xs opacity-85 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5 truncate"
                  title={h.text}
                >
                  {h.text}
                </button>
              ))}
            </nav>
          )
        ) : tab === 'bookmarks' ? (
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={bookmarkFilter}
                onChange={(e) => setBookmarkFilter(e.target.value)}
                placeholder="책갈피 메모·태그 필터..."
                className="flex-1 min-w-0 px-2 py-1 rounded border border-slate-300/80 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 text-xs"
              />
              <button
                type="button"
                onClick={() => setQuickAddOpen((prev) => !prev)}
                className="p-1.5 rounded bg-amber-500 text-white hover:bg-amber-600 shrink-0"
                title="현재 스크롤 위치에 책갈피 추가"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
              </button>
            </div>

            {quickAddOpen && (
              <form
                onSubmit={(e) => void handleQuickAddCurrentPosition(e)}
                className="p-2.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 space-y-2"
              >
                <div className="font-medium text-[11px]">현재 위치 책갈피 추가</div>
                <input
                  autoFocus
                  type="text"
                  value={quickNote}
                  onChange={(e) => setQuickNote(e.target.value)}
                  placeholder="메모 입력"
                  className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <input
                  type="text"
                  value={quickTags}
                  onChange={(e) => setQuickTags(e.target.value)}
                  placeholder="태그 (쉼표 구분)"
                  className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <div className="flex justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => setQuickAddOpen(false)}
                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    className="px-2.5 py-0.5 rounded bg-blue-600 text-white hover:bg-blue-700"
                  >
                    저장
                  </button>
                </div>
              </form>
            )}

            {docBookmarks.length === 0 ? (
              <p className="text-[11px] opacity-55 py-4 text-center leading-relaxed">
                등록된 위치 책갈피가 없습니다.
                <br />
                본문에서 텍스트를 드래그해 책갈피를 추가하거나 위 버튼으로 현재 위치를 저장하십시오.
              </p>
            ) : (
              <ul className="space-y-2">
                {docBookmarks.map((b) => (
                  <li
                    key={b.id}
                    onClick={() => void jumpToBookmark(b)}
                    className="group p-2.5 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white/60 dark:bg-white/[0.03] hover:border-blue-400 cursor-pointer space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: b.color }}
                        />
                        <span className="font-semibold truncate">
                          {b.note || b.headingText || '책갈피'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void deleteBookmark(b.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-red-500 hover:bg-red-100 dark:hover:bg-red-900/40 shrink-0"
                        title="책갈피 삭제"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>

                    {b.quoteText && (
                      <p className="text-[11px] opacity-70 line-clamp-2 pl-2 border-l-2 border-slate-300 dark:border-slate-700">
                        {b.quoteText}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-1">
                      {b.headingText && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.08] truncate max-w-[140px]">
                          § {b.headingText}
                        </span>
                      )}
                      {b.tags.map((t) => (
                        <span
                          key={t}
                          className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold opacity-80">즐겨찾기</span>
              <button
                type="button"
                onClick={() => void toggleActiveDocFavorite()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-800/70 hover:bg-black/5 dark:hover:bg-white/10"
              >
                <Star
                  className={`w-3.5 h-3.5 ${
                    meta.isFavorite ? 'fill-amber-400 text-amber-400' : 'text-slate-400'
                  }`}
                />
                <span>{meta.isFavorite ? '지정됨' : '미지정'}</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="font-semibold opacity-80">카테고리</label>
                <button
                  type="button"
                  onClick={() => setCategoryModalOpen(true)}
                  className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline"
                >
                  관리
                </button>
              </div>
              <select
                value={meta.categoryId ?? ''}
                onChange={(e) => void setActiveDocCategory(e.target.value || null)}
                className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                <option value="">미분류</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold opacity-80">태그</label>
              <div className="flex gap-1">
                <input
                  type="text"
                  value={newTagInput}
                  onChange={(e) => setNewTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAddTag();
                    }
                  }}
                  placeholder="태그 입력 후 Enter"
                  className="flex-1 min-w-0 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
                <button
                  type="button"
                  onClick={() => void handleAddTag()}
                  className="px-2 py-1 rounded bg-blue-600 text-white hover:bg-blue-700"
                  title="태그 추가"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex flex-wrap gap-1 pt-1">
                {meta.tags.length === 0 ? (
                  <span className="opacity-50">등록된 태그 없음</span>
                ) : (
                  meta.tags.map((tag) => {
                    const isFrontmatterTag = fmTagSet.has(tag.toLowerCase());
                    return (
                      <span
                        key={tag}
                        title={
                          isFrontmatterTag
                            ? '문서 Frontmatter에서 자동 인식된 태그 (원본 무변경)'
                            : '앱 분류 DB에 저장된 태그'
                        }
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] ${
                          isFrontmatterTag
                            ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-200'
                            : 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <span>#{tag}</span>
                        {!isFrontmatterTag && (
                          <button
                            type="button"
                            onClick={() => void handleRemoveTag(tag)}
                            className="hover:text-red-600"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </span>
                    );
                  })
                )}
              </div>
              <p className="text-[11px] opacity-55">
                보라색 태그는 Frontmatter에서 자동 인식되며, 추가 태그는 원본 파일 수정 없이 앱 DB에
                저장됩니다.
              </p>
            </div>

            <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-1.5 text-[11px] opacity-70">
              <div className="font-semibold opacity-100 text-xs">파일 정보</div>
              <div>제목: {meta.title}</div>
              <div className="break-all">경로: {meta.relativePath}</div>
              <div>크기: {(meta.sizeBytes / 1024).toFixed(1)} KB</div>
              <div>수정일: {new Date(meta.mtimeMs).toLocaleString('ko-KR')}</div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
