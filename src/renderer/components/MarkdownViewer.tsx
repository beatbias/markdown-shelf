import React, { useEffect, useRef, useState } from 'react';
import { BookmarkPlus, Globe, Sparkles, X } from 'lucide-react';
import { highlightCodeBlock, renderMarkdownToHtml } from '../lib/markdownPipeline';
import { getThemePreset } from '../lib/themes';
import { CONTENT_WIDTH_CONFIG, useAppStore } from '../store/useAppStore';
import { toTabId } from '../store/tabState';
import { MermaidZoomModal } from './MermaidZoomModal';

interface MarkdownViewerProps {
  content: string;
  filePath: string;
  tabId?: string;
  initialScrollTop?: number;
  onScrollChange?: (scrollTop: number) => void;
}

interface SelectionPopoverState {
  text: string;
  x: number;
  y: number;
  headingId: string | null;
  headingText: string | null;
  scrollRatio: number;
}

const BOOKMARK_COLORS = ['#f59e0b', '#3b82f6', '#10b981', '#ec4899', '#8b5cf6'];

function cleanupMermaidArtifacts(renderId: string): void {
  document.getElementById(renderId)?.remove();
  document.getElementById(`d${renderId}`)?.remove();
}

function createMermaidErrorBox(rawCode: string, error: unknown): HTMLDivElement {
  const box = document.createElement('div');
  box.className = 'md-mermaid-error';

  const header = document.createElement('div');
  header.className = 'md-mermaid-error-title';
  header.textContent = 'Mermaid 다이어그램 문법 오류로 렌더링할 수 없습니다.';

  const msgText =
    error instanceof Error && error.message
      ? error.message.split('\n').slice(0, 3).join('\n')
      : '다이어그램 구문을 확인해 주십시오.';
  const detailMsg = document.createElement('pre');
  detailMsg.className = 'md-mermaid-error-msg';
  detailMsg.textContent = msgText;

  const details = document.createElement('details');
  details.className = 'md-mermaid-error-source';
  const summary = document.createElement('summary');
  summary.textContent = '원본 Mermaid 코드 보기';
  const srcPre = document.createElement('pre');
  const srcCode = document.createElement('code');
  srcCode.textContent = rawCode;
  srcPre.appendChild(srcCode);
  details.appendChild(summary);
  details.appendChild(srcPre);

  box.appendChild(header);
  box.appendChild(detailMsg);
  box.appendChild(details);
  return box;
}

function findNearestHeadingAbove(
  articleEl: HTMLElement,
  targetTopViewport: number
): { id: string | null; text: string | null } {
  const headings = Array.from(articleEl.querySelectorAll<HTMLElement>('h1, h2, h3, h4'));
  let best: HTMLElement | null = null;
  for (const h of headings) {
    const rect = h.getBoundingClientRect();
    if (rect.top <= targetTopViewport + 12) {
      best = h;
    } else {
      break;
    }
  }
  return best ? { id: best.id || null, text: best.textContent?.trim() || null } : { id: null, text: null };
}

function findElementByQuoteText(articleEl: HTMLElement, quoteText: string): HTMLElement | null {
  const normalizedQuote = quoteText.replace(/\s+/g, ' ').trim();
  if (!normalizedQuote) return null;

  // 앞 48자 또는 전체를 기준으로 블록/텍스트 매칭
  const needle = normalizedQuote.slice(0, 48).toLowerCase();
  const blocks = Array.from(
    articleEl.querySelectorAll<HTMLElement>('p, li, td, th, blockquote, h1, h2, h3, h4, pre')
  );
  for (const block of blocks) {
    const blockText = (block.textContent ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (blockText.includes(needle)) {
      return block;
    }
  }

  const walker = document.createTreeWalker(articleEl, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const txt = (node.textContent ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (txt && txt.includes(needle.slice(0, 24))) {
      return node.parentElement;
    }
    node = walker.nextNode();
  }
  return null;
}

function flashTargetElement(el: HTMLElement): void {
  el.classList.remove('md-bookmark-flash');
  // 리플로우 강제 후 애니메이션 재시작
  void el.offsetWidth;
  el.classList.add('md-bookmark-flash');
  setTimeout(() => {
    el.classList.remove('md-bookmark-flash');
  }, 2200);
}

export const MarkdownViewer: React.FC<MarkdownViewerProps> = ({
  content,
  filePath,
  tabId,
  initialScrollTop = 0,
  onScrollChange
}) => {
  const {
    theme,
    contentWidthMode,
    activeDocument,
    setTocHeadings,
    createBookmark,
    pendingBookmarkJump,
    clearPendingBookmarkJump,
    openGeminiWindow,
    showToast
  } = useAppStore();

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initialScrollTopRef = useRef<number>(initialScrollTop);
  const restoredTabKeyRef = useRef<string | null>(null);

  const [renderedHtml, setRenderedHtml] = useState<string>('');
  const [renderedForTabId, setRenderedForTabId] = useState<string | undefined>(undefined);
  const [zoomedMermaidSvg, setZoomedMermaidSvg] = useState<string | null>(null);

  const [selectionPopover, setSelectionPopover] = useState<SelectionPopoverState | null>(null);
  const [bookmarkFormOpen, setBookmarkFormOpen] = useState(false);
  const [bookmarkNote, setBookmarkNote] = useState('');
  const [bookmarkTags, setBookmarkTags] = useState('');
  const [bookmarkColor, setBookmarkColor] = useState(BOOKMARK_COLORS[0]);

  initialScrollTopRef.current = initialScrollTop;

  // 탭 전환 후 해당 탭의 HTML이 준비되면 1회만 저장된 스크롤 위치 복원
  useEffect(() => {
    const el = scrollContainerRef.current;
    const currentKey = tabId ?? filePath;
    if (!el || !renderedHtml || renderedForTabId !== currentKey) return;
    if (restoredTabKeyRef.current === currentKey) return;

    restoredTabKeyRef.current = currentKey;
    const targetTop = initialScrollTopRef.current;
    const frameId = requestAnimationFrame(() => {
      el.scrollTop = targetTop;
    });
    return () => cancelAnimationFrame(frameId);
  }, [tabId, filePath, renderedHtml, renderedForTabId]);

  useEffect(() => {
    return () => {
      if (scrollTimerRef.current) {
        clearTimeout(scrollTimerRef.current);
      }
    };
  }, []);

  // 문서 전환 시 선택 팝오버 닫기
  useEffect(() => {
    setSelectionPopover(null);
    setBookmarkFormOpen(false);
  }, [filePath, tabId]);

  // 바깥 클릭 시 선택 팝오버 닫기
  useEffect(() => {
    if (!selectionPopover) return;
    const onMouseDown = (e: MouseEvent): void => {
      if (popoverRef.current && popoverRef.current.contains(e.target as Node)) {
        return;
      }
      setSelectionPopover(null);
      setBookmarkFormOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [selectionPopover]);

  useEffect(() => {
    let cancelled = false;
    const currentKey = tabId ?? filePath;
    void renderMarkdownToHtml(content, filePath).then((res) => {
      if (cancelled) return;
      setRenderedHtml(res.html);
      setRenderedForTabId(currentKey);
      setTocHeadings(res.headings);
    });
    return () => {
      cancelled = true;
    };
  }, [content, filePath, tabId, setTocHeadings]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !renderedHtml) return;

    let cancelled = false;
    container.innerHTML = renderedHtml;

    const themePreset = getThemePreset(theme);

    const enhanceBlocks = async (): Promise<void> => {
      const preElements = Array.from(container.querySelectorAll('pre'));
      let mermaidIndex = 0;
      let mermaidApi: (typeof import('mermaid'))['default'] | null = null;

      for (const pre of preElements) {
        if (cancelled) return;
        const codeEl = pre.querySelector('code');
        if (!codeEl) continue;

        const rawCode = codeEl.textContent ?? '';
        const classMatch = codeEl.className.match(/language-([^\s]+)/);
        const lang = classMatch ? classMatch[1].toLowerCase() : 'text';

        if (lang === 'mermaid') {
          mermaidIndex += 1;
          const renderId = `mermaid-view-${Date.now()}-${mermaidIndex}`;
          try {
            if (!mermaidApi) {
              const mod = await import('mermaid');
              if (cancelled) return;
              mermaidApi = mod.default;
              mermaidApi.initialize({
                startOnLoad: false,
                theme: themePreset.mermaidTheme,
                securityLevel: 'strict',
                suppressErrorRendering: true
              });
            }
            await mermaidApi.parse(rawCode);
            const { svg } = await mermaidApi.render(renderId, rawCode);
            cleanupMermaidArtifacts(renderId);
            if (cancelled) return;

            const wrapper = document.createElement('div');
            wrapper.className = 'md-mermaid-box';
            wrapper.title = '클릭하여 다이어그램 확대 보기';
            wrapper.setAttribute('role', 'button');
            wrapper.setAttribute('tabindex', '0');

            const hint = document.createElement('span');
            hint.className = 'md-mermaid-zoom-hint';
            hint.textContent = '클릭하여 확대';

            const svgContainer = document.createElement('div');
            svgContainer.className = 'md-mermaid-svg-wrap';
            svgContainer.innerHTML = svg;

            wrapper.appendChild(hint);
            wrapper.appendChild(svgContainer);

            const openZoom = (): void => {
              setZoomedMermaidSvg(svg);
            };
            wrapper.addEventListener('click', openZoom);
            wrapper.addEventListener('keydown', (e: KeyboardEvent) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openZoom();
              }
            });

            pre.replaceWith(wrapper);
          } catch (err) {
            cleanupMermaidArtifacts(renderId);
            if (cancelled) return;
            pre.replaceWith(createMermaidErrorBox(rawCode, err));
          }
          continue;
        }

        try {
          const highlightedHtml = await highlightCodeBlock(rawCode, lang, theme);
          if (cancelled) return;

          const toolbar = document.createElement('div');
          toolbar.className = 'md-code-toolbar';
          const langSpan = document.createElement('span');
          langSpan.textContent = lang;
          const copyBtn = document.createElement('button');
          copyBtn.type = 'button';
          copyBtn.textContent = '복사';
          copyBtn.className =
            'px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200';
          copyBtn.addEventListener('click', () => {
            void navigator.clipboard.writeText(rawCode).then(() => {
              copyBtn.textContent = '복사됨';
              setTimeout(() => {
                copyBtn.textContent = '복사';
              }, 1500);
            });
          });
          toolbar.appendChild(langSpan);
          toolbar.appendChild(copyBtn);

          const temp = document.createElement('div');
          temp.innerHTML = highlightedHtml;
          const shikiPre = temp.firstElementChild;
          if (shikiPre && pre.parentNode) {
            pre.parentNode.insertBefore(toolbar, pre);
            pre.replaceWith(shikiPre);
          }
        } catch {
          // 하이라이팅 실패 시 기본 <pre> 유지
        }
      }
    };

    void enhanceBlocks();

    return () => {
      cancelled = true;
    };
  }, [renderedHtml, theme]);

  // 책갈피 위치 이동 처리 (인용구 매칭 -> 헤딩 매칭 -> 스크롤 비율 폴백)
  useEffect(() => {
    if (!pendingBookmarkJump) return;
    const { bookmark } = pendingBookmarkJump;
    if (toTabId(bookmark.filePath) !== toTabId(filePath)) return;
    if (!renderedHtml || renderedForTabId !== (tabId ?? filePath)) return;

    const scrollEl = scrollContainerRef.current;
    const articleEl = containerRef.current;
    if (!scrollEl || !articleEl) return;

    const frameId = requestAnimationFrame(() => {
      let targetEl: HTMLElement | null = findElementByQuoteText(articleEl, bookmark.quoteText);

      if (!targetEl && bookmark.headingId) {
        targetEl = document.getElementById(bookmark.headingId);
      }
      if (!targetEl && bookmark.headingText) {
        const headings = Array.from(articleEl.querySelectorAll<HTMLElement>('h1, h2, h3, h4'));
        targetEl =
          headings.find((h) => h.textContent?.trim() === bookmark.headingText) ?? null;
      }

      if (targetEl) {
        const containerRect = scrollEl.getBoundingClientRect();
        const targetRect = targetEl.getBoundingClientRect();
        const dest = scrollEl.scrollTop + (targetRect.top - containerRect.top) - 48;
        scrollEl.scrollTo({ top: Math.max(0, dest), behavior: 'smooth' });
        flashTargetElement(targetEl);
      } else {
        const maxScroll = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
        scrollEl.scrollTo({ top: Math.round(maxScroll * bookmark.scrollRatio), behavior: 'smooth' });
      }

      clearPendingBookmarkJump();
    });

    return () => cancelAnimationFrame(frameId);
  }, [pendingBookmarkJump, filePath, tabId, renderedHtml, renderedForTabId, clearPendingBookmarkJump]);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>): void => {
    if (selectionPopover && !bookmarkFormOpen) {
      setSelectionPopover(null);
    }
    if (!onScrollChange) return;
    const nextTop = e.currentTarget.scrollTop;
    if (scrollTimerRef.current) {
      clearTimeout(scrollTimerRef.current);
    }
    scrollTimerRef.current = setTimeout(() => {
      onScrollChange(nextTop);
    }, 120);
  };

  const handleMouseUp = (): void => {
    const selection = window.getSelection();
    const articleEl = containerRef.current;
    const scrollEl = scrollContainerRef.current;
    if (!selection || selection.isCollapsed || !articleEl || !scrollEl) {
      return;
    }

    const text = selection.toString().trim();
    if (text.length < 2) {
      return;
    }

    const range = selection.getRangeAt(0);
    if (!articleEl.contains(range.commonAncestorContainer)) {
      return;
    }

    const rect = range.getBoundingClientRect();
    const scrollRect = scrollEl.getBoundingClientRect();
    const maxScroll = Math.max(1, scrollEl.scrollHeight - scrollEl.clientHeight);
    const scrollRatio = Math.max(0, Math.min(1, scrollEl.scrollTop / maxScroll));
    const heading = findNearestHeadingAbove(articleEl, rect.top);

    const centerX = rect.left - scrollRect.left + rect.width / 2;
    const clampedX = Math.max(140, Math.min(scrollRect.width - 140, centerX));
    const topY = Math.max(12, rect.top - scrollRect.top - 48);

    setSelectionPopover({
      text,
      x: clampedX,
      y: topY,
      headingId: heading.id,
      headingText: heading.text,
      scrollRatio
    });
    setBookmarkFormOpen(false);
    setBookmarkNote('');
    setBookmarkTags('');
  };

  const handleGoogleSearch = async (): Promise<void> => {
    if (!selectionPopover) return;
    const query = selectionPopover.text.slice(0, 300);
    const url = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
    try {
      await window.mdApi.openExternalUrl(url);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '브라우저 열기 실패');
    }
    setSelectionPopover(null);
  };

  const handleAskGemini = (): void => {
    if (!selectionPopover) return;
    openGeminiWindow(selectionPopover.text);
    setSelectionPopover(null);
  };

  const handleSaveBookmark = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!selectionPopover || !activeDocument) return;
    const tags = bookmarkTags
      .split(/[,#\s]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    await createBookmark({
      documentId: activeDocument.metadata.documentId,
      quoteText: selectionPopover.text,
      headingId: selectionPopover.headingId,
      headingText: selectionPopover.headingText,
      scrollRatio: selectionPopover.scrollRatio,
      note: bookmarkNote,
      tags,
      color: bookmarkColor
    });
    setSelectionPopover(null);
    setBookmarkFormOpen(false);
    window.getSelection()?.removeAllRanges();
  };

  const handleArticleClick = (e: React.MouseEvent<HTMLElement>): void => {
    const target = e.target as HTMLElement | null;
    const anchor = target?.closest('a[href^="#"]') as HTMLAnchorElement | null;
    if (!anchor) return;
    const rawHref = anchor.getAttribute('href');
    if (!rawHref || rawHref.length < 2) return;

    const targetId = decodeURIComponent(rawHref.slice(1));
    const scrollEl = scrollContainerRef.current;
    const articleEl = containerRef.current;
    if (!scrollEl || !articleEl) return;

    const destEl =
      articleEl.querySelector<HTMLElement>(`[id="${CSS.escape(targetId)}"]`) ??
      document.getElementById(targetId);
    if (!destEl) return;

    e.preventDefault();
    const containerRect = scrollEl.getBoundingClientRect();
    const destRect = destEl.getBoundingClientRect();
    const nextTop = scrollEl.scrollTop + (destRect.top - containerRect.top) - 48;
    scrollEl.scrollTo({ top: Math.max(0, nextTop), behavior: 'smooth' });
    flashTargetElement(destEl);
  };

  const maxWidthValue = CONTENT_WIDTH_CONFIG[contentWidthMode].maxWidth;

  return (
    <div className="relative h-full overflow-hidden">
      <div
        ref={scrollContainerRef}
        data-md-viewer-scroll="true"
        onScroll={handleScroll}
        onMouseUp={handleMouseUp}
        className="h-full overflow-y-auto px-8 pt-6 pb-24"
      >
        <article
          ref={containerRef}
          onClick={handleArticleClick}
          style={{ maxWidth: maxWidthValue }}
          className="md-viewer-content mx-auto w-full"
        />
        <MermaidZoomModal
          svgHtml={zoomedMermaidSvg}
          onClose={() => setZoomedMermaidSvg(null)}
        />
      </div>

      {selectionPopover && (
        <div
          ref={popoverRef}
          style={{
            left: `${selectionPopover.x}px`,
            top: `${selectionPopover.y}px`,
            transform: 'translateX(-50%)'
          }}
          className="app-floating-toolbar absolute z-40 rounded-xl shadow-xl select-none"
        >
          {!bookmarkFormOpen ? (
            <div className="flex items-center gap-1 px-1.5 py-1 whitespace-nowrap">
              <button
                type="button"
                onClick={() => setBookmarkFormOpen(true)}
                className="app-floating-btn text-amber-600 dark:text-amber-400"
                title="선택 영역을 책갈피로 저장"
              >
                <BookmarkPlus className="w-3.5 h-3.5 shrink-0" />
                <span>책갈피</span>
              </button>
              <span className="app-floating-sep" aria-hidden="true" />
              <button
                type="button"
                onClick={() => void handleGoogleSearch()}
                className="app-floating-btn"
                title="선택 영역을 기본 브라우저에서 Google 검색"
              >
                <Globe className="w-3.5 h-3.5 shrink-0" />
                <span>Google 검색</span>
              </button>
              <span className="app-floating-sep" aria-hidden="true" />
              <button
                type="button"
                onClick={handleAskGemini}
                className="app-floating-btn text-blue-600 dark:text-blue-400"
                title="선택 영역에 대해 Gemini AI에게 질문"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Gemini에게 묻기</span>
              </button>
            </div>
          ) : (
            <form
              onSubmit={(e) => void handleSaveBookmark(e)}
              className="w-72 p-3 space-y-2.5 text-xs whitespace-normal"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold">위치 책갈피 추가</span>
                <button
                  type="button"
                  onClick={() => {
                    setBookmarkFormOpen(false);
                    setSelectionPopover(null);
                  }}
                  className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="px-2 py-1.5 rounded bg-black/[0.04] dark:bg-white/[0.06] text-[11px] line-clamp-2 opacity-80">
                “{selectionPopover.text}”
              </div>
              <input
                autoFocus
                type="text"
                value={bookmarkNote}
                onChange={(e) => setBookmarkNote(e.target.value)}
                placeholder="메모 (예: 검토 필요, 핵심 수식)"
                className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <input
                type="text"
                value={bookmarkTags}
                onChange={(e) => setBookmarkTags(e.target.value)}
                placeholder="태그 (쉼표 구분: 설계, 중요)"
                className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  {BOOKMARK_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setBookmarkColor(c)}
                      style={{ backgroundColor: c }}
                      className={`w-4 h-4 rounded-full ${
                        bookmarkColor === c ? 'ring-2 ring-offset-1 ring-blue-500' : ''
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="submit"
                  className="px-3 py-1 rounded bg-blue-600 text-white font-medium hover:bg-blue-700"
                >
                  저장
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
