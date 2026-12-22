import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  Check,
  Copy,
  GripHorizontal,
  Loader2,
  Maximize2,
  Minimize2,
  Replace,
  Send,
  Settings,
  Sparkles,
  X
} from 'lucide-react';
import type { GeminiAskPurpose } from '@shared/types';
import { TITLE_BAR_HEIGHT } from '@shared/windowChrome';
import { renderMarkdownToHtml } from '../lib/markdownPipeline';
import { getModKeyLabel } from '../lib/platform';
import { useAppStore } from '../store/useAppStore';

interface PromptPreset {
  label: string;
  purpose: GeminiAskPurpose;
  prompt: string;
}

const PROMPT_PRESETS: PromptPreset[] = [
  {
    label: '문장 다듬기 (대체)',
    purpose: 'replace',
    prompt: '선택된 문장을 의미는 유지하면서 더 명확하고 자연스러운 기술 문서 표현으로 다듬어 주세요.'
  },
  {
    label: '번역 (대체)',
    purpose: 'replace',
    prompt: '선택된 내용이 한국어면 자연스러운 기술 영어로, 영어면 자연스러운 한국어로 번역해 주세요.'
  },
  {
    label: '쉽게 설명 (부연)',
    purpose: 'annotate',
    prompt: '선택된 문구의 핵심 의미와 배경을 실무자가 이해하기 쉽게 문단 아래 부연 설명으로 작성해 주세요.'
  },
  {
    label: '핵심 요약 (부연)',
    purpose: 'annotate',
    prompt: '선택된 문구와 관련된 핵심 포인트를 간결한 부연 설명으로 정리해 주세요.'
  },
  {
    label: '기술 검토 (부연)',
    purpose: 'annotate',
    prompt: '선택된 내용에서 실무 적용 시 주의사항이나 보완 포인트를 부연 설명으로 정리해 주세요.'
  }
];

const PURPOSE_OPTIONS: Array<{ id: GeminiAskPurpose; label: string; hint: string }> = [
  {
    id: 'replace',
    label: '수정안 (대체용)',
    hint: '원문과 유사한 길이·문체의 단일 수정안을 생성합니다.'
  },
  {
    id: 'annotate',
    label: '부연 설명 (문단 하단)',
    hint: '선택 문구가 속한 문단 바로 아래에 붙일 보충 설명을 생성합니다.'
  },
  {
    id: 'general',
    label: '자유 질문',
    hint: '형식 제약 없이 자유롭게 질문하고 답변을 확인합니다.'
  }
];

interface WindowSize {
  width: number;
  height: number;
}

type ResizeDirection = 'e' | 'w' | 's' | 'se' | 'sw';

const SIZE_STORAGE_KEY = 'markdown-shelf-gemini-win-size';
const DEFAULT_WIDTH = 560;
const DEFAULT_EXPANDED_HEIGHT = 600;
const MIN_WIDTH = 380;
const MIN_HEIGHT = 340;
const VIEWPORT_MARGIN = 12;
const TOP_SAFE_MARGIN = TITLE_BAR_HEIGHT + 8;

function clampSize(width: number, height: number): WindowSize {
  const maxW = Math.max(MIN_WIDTH, window.innerWidth - VIEWPORT_MARGIN * 2);
  const maxH = Math.max(MIN_HEIGHT, window.innerHeight - TOP_SAFE_MARGIN - VIEWPORT_MARGIN);
  return {
    width: Math.min(maxW, Math.max(MIN_WIDTH, Math.round(width))),
    height: Math.min(maxH, Math.max(MIN_HEIGHT, Math.round(height)))
  };
}

function clampPos(x: number, y: number, width: number, height: number): { x: number; y: number } {
  const maxX = Math.max(VIEWPORT_MARGIN, window.innerWidth - width - VIEWPORT_MARGIN);
  const maxY = Math.max(TOP_SAFE_MARGIN, window.innerHeight - height - VIEWPORT_MARGIN);
  return {
    x: Math.min(maxX, Math.max(VIEWPORT_MARGIN, Math.round(x))),
    y: Math.min(maxY, Math.max(TOP_SAFE_MARGIN, Math.round(y)))
  };
}

function loadStoredSize(): WindowSize {
  try {
    const raw = localStorage.getItem(SIZE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (
        parsed &&
        typeof parsed === 'object' &&
        'width' in parsed &&
        'height' in parsed &&
        typeof (parsed as WindowSize).width === 'number' &&
        typeof (parsed as WindowSize).height === 'number'
      ) {
        return clampSize((parsed as WindowSize).width, (parsed as WindowSize).height);
      }
    }
  } catch {
    // 무시
  }
  return clampSize(DEFAULT_WIDTH, DEFAULT_EXPANDED_HEIGHT);
}

function saveStoredSize(size: WindowSize): void {
  try {
    localStorage.setItem(SIZE_STORAGE_KEY, JSON.stringify(size));
  } catch {
    // 무시
  }
}

export const GeminiFloatingWindow: React.FC = () => {
  const {
    runtimeInfo,
    geminiWindow,
    closeGeminiWindow,
    settings,
    setSettingsModalOpen,
    applyGeminiResultToActiveDoc
  } = useAppStore();

  const [purpose, setPurpose] = useState<GeminiAskPurpose>('annotate');
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [responseText, setResponseText] = useState('');
  const [responseModel, setResponseModel] = useState('');
  const [responsePurpose, setResponsePurpose] = useState<GeminiAskPurpose>('annotate');
  const [responseHtml, setResponseHtml] = useState('');
  const [copied, setCopied] = useState(false);

  const [size, setSize] = useState<WindowSize>(() => loadStoredSize());
  const [hasManualHeight, setHasManualHeight] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    const initial = loadStoredSize();
    return clampPos(window.innerWidth - initial.width - 24, 56, initial.width, 420);
  });
  const [isExpanded, setIsExpanded] = useState(false);
  const prevBoundsRef = useRef<{
    pos: { x: number; y: number };
    size: WindowSize;
    hasManualHeight: boolean;
  } | null>(null);
  const winRef = useRef<HTMLDivElement | null>(null);

  // 새로 열릴 때 초기 컴팩트 모드로 전환하고 입력·이전 응답 초기화
  useEffect(() => {
    if (!geminiWindow.open) return;
    setPurpose(geminiWindow.selectedText.trim() ? 'annotate' : 'general');
    setPrompt(geminiWindow.initialPrompt || '');
    setErrorMessage(null);
    setResponseText('');
    setResponseHtml('');
    setResponseModel('');
    setCopied(false);
    setHasManualHeight(false);
    setIsExpanded(false);
  }, [geminiWindow.open, geminiWindow.selectedText, geminiWindow.initialPrompt]);

  // 브라우저 창 크기 변경 시 플로팅 창 경계 보정
  useEffect(() => {
    const onResize = (): void => {
      setSize((prevSize) => {
        const nextSize = clampSize(prevSize.width, prevSize.height);
        const currentHeight = winRef.current?.getBoundingClientRect().height ?? nextSize.height;
        setPos((prevPos) => clampPos(prevPos.x, prevPos.y, nextSize.width, currentHeight));
        return nextSize;
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!responseText) {
      setResponseHtml('');
      return;
    }
    let cancelled = false;
    void renderMarkdownToHtml(responseText, '').then((res) => {
      if (!cancelled) {
        setResponseHtml(res.html);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [responseText]);

  if (!geminiWindow.open) {
    return null;
  }

  const showResultPanel = Boolean(loading || responseHtml || errorMessage || hasManualHeight || isExpanded);

  const runAsk = async (
    overridePrompt?: string,
    overridePurpose?: GeminiAskPurpose
  ): Promise<void> => {
    const finalPrompt = (overridePrompt ?? prompt).trim();
    const finalPurpose = overridePurpose ?? purpose;
    if (!finalPrompt) return;

    setLoading(true);
    setErrorMessage(null);
    setResponseText('');
    setResponseHtml('');
    // 응답 영역이 펼쳐질 때 화면 하단을 넘지 않도록 위치 보정
    setPos((prev) => clampPos(prev.x, prev.y, size.width, size.height));
    try {
      const res = await window.mdApi.askGemini({
        selectedText: geminiWindow.selectedText,
        prompt: finalPrompt,
        documentTitle: geminiWindow.documentTitle || undefined,
        purpose: finalPurpose
      });
      setResponseText(res.text);
      setResponseModel(res.model);
      setResponsePurpose(finalPurpose);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Gemini 요청 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return;
    const rect = winRef.current?.getBoundingClientRect();
    if (!rect) return;
    e.preventDefault();

    const startMouseX = e.clientX;
    const startMouseY = e.clientY;
    const originX = rect.left;
    const originY = rect.top;

    const onMove = (ev: PointerEvent): void => {
      setPos(
        clampPos(
          originX + (ev.clientX - startMouseX),
          originY + (ev.clientY - startMouseY),
          rect.width,
          rect.height
        )
      );
    };

    const onUp = (): void => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleResizeStart = (
    dir: ResizeDirection,
    e: React.PointerEvent<HTMLDivElement>
  ): void => {
    if (e.button !== 0) return;
    const rect = winRef.current?.getBoundingClientRect();
    if (!rect) return;
    e.preventDefault();
    e.stopPropagation();

    const startMouseX = e.clientX;
    const startMouseY = e.clientY;
    const startW = rect.width;
    const startH = rect.height;
    const startX = rect.left;
    const startY = rect.top;
    const verticalResize = dir === 's' || dir === 'se' || dir === 'sw';
    let latestSize: WindowSize = { width: startW, height: startH };

    setIsExpanded(false);
    if (verticalResize) {
      setHasManualHeight(true);
    }

    const onMove = (ev: PointerEvent): void => {
      const dx = ev.clientX - startMouseX;
      const dy = ev.clientY - startMouseY;

      let nextW = startW;
      let nextH = startH;
      let nextX = startX;

      if (dir === 'e' || dir === 'se') {
        const maxAllowedW = window.innerWidth - startX - VIEWPORT_MARGIN;
        nextW = Math.min(maxAllowedW, Math.max(MIN_WIDTH, startW + dx));
      } else if (dir === 'w' || dir === 'sw') {
        const rightEdge = startX + startW;
        const clampedLeft = Math.max(
          VIEWPORT_MARGIN,
          Math.min(rightEdge - MIN_WIDTH, startX + dx)
        );
        nextX = clampedLeft;
        nextW = rightEdge - clampedLeft;
      }

      if (verticalResize) {
        const maxAllowedH = window.innerHeight - startY - VIEWPORT_MARGIN;
        nextH = Math.min(maxAllowedH, Math.max(MIN_HEIGHT, startH + dy));
      }

      latestSize = clampSize(nextW, verticalResize ? nextH : size.height);
      setSize(latestSize);
      setPos(clampPos(nextX, startY, latestSize.width, verticalResize ? latestSize.height : startH));
    };

    const onUp = (): void => {
      saveStoredSize(latestSize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleToggleExpand = (): void => {
    if (isExpanded && prevBoundsRef.current) {
      const restoredSize = clampSize(
        prevBoundsRef.current.size.width,
        prevBoundsRef.current.size.height
      );
      const restoredPos = clampPos(
        prevBoundsRef.current.pos.x,
        prevBoundsRef.current.pos.y,
        restoredSize.width,
        restoredSize.height
      );
      setSize(restoredSize);
      setPos(restoredPos);
      setHasManualHeight(prevBoundsRef.current.hasManualHeight);
      setIsExpanded(false);
      return;
    }

    prevBoundsRef.current = { pos, size, hasManualHeight };
    const expanded = clampSize(window.innerWidth * 0.82, window.innerHeight * 0.84);
    const centered = clampPos(
      (window.innerWidth - expanded.width) / 2,
      (window.innerHeight - expanded.height) / 2,
      expanded.width,
      expanded.height
    );
    setSize(expanded);
    setPos(centered);
    setHasManualHeight(true);
    setIsExpanded(true);
  };

  const handleCopy = async (): Promise<void> => {
    if (!responseText) return;
    await navigator.clipboard.writeText(responseText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleApply = (mode: 'replace' | 'append'): void => {
    if (!responseText) return;
    const ok = applyGeminiResultToActiveDoc(mode, geminiWindow.selectedText, responseText);
    if (ok) {
      closeGeminiWindow();
    }
  };

  const hasApiKey = Boolean(settings?.hasGeminiApiKey);
  const modKey = getModKeyLabel(runtimeInfo?.platform);
  const selectedCharCount = geminiWindow.selectedText.trim().length;
  const responseCharCount = responseText.trim().length;
  const activePurposeInfo =
    PURPOSE_OPTIONS.find((opt) => opt.id === purpose) ?? PURPOSE_OPTIONS[0];
  const isReplacePrimary = responsePurpose === 'replace';

  return (
    <div
      ref={winRef}
      style={{
        left: `${pos.x}px`,
        top: `${pos.y}px`,
        width: `${size.width}px`,
        height: showResultPanel ? `${size.height}px` : 'auto',
        maxHeight: `calc(100vh - ${VIEWPORT_MARGIN * 2}px)`
      }}
      role="dialog"
      aria-label="Gemini AI 도우미"
      className="app-titlebar-no-drag fixed z-50 flex flex-col rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden"
    >
      {/* 상단 드래그 헤더 */}
      <div
        onPointerDown={handleDragStart}
        className="px-3.5 py-2.5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 cursor-grab active:cursor-grabbing select-none shrink-0"
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripHorizontal className="w-3.5 h-3.5 opacity-45 shrink-0" />
          <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <span className="text-xs font-semibold truncate">Gemini AI</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono opacity-80 truncate">
            {responseModel || settings?.geminiModel || 'gemini-3.8-flash'}
          </span>
        </div>
        <div
          className="flex items-center gap-1 shrink-0"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={handleToggleExpand}
            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800"
            title={isExpanded ? '이전 크기로 복원' : '창 크게 보기'}
            aria-label={isExpanded ? '이전 크기로 복원' : '창 크게 보기'}
          >
            {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setSettingsModalOpen(true, 'gemini')}
            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800"
            title="API Key 및 모델 설정"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={closeGeminiWindow}
            className="p-1 rounded hover:bg-red-100 hover:text-red-600 dark:hover:bg-red-900/40"
            title="닫기"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 본문 영역: 초기에는 컴팩트, 응답/확장 시 결과 영역이 flex-1로 가변 확장 */}
      <div className="p-3.5 flex flex-col gap-2.5 flex-1 min-h-0 overflow-hidden text-xs">
        {!hasApiKey && (
          <div className="p-2.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 flex items-center justify-between gap-2 text-amber-900 dark:text-amber-200 shrink-0">
            <div className="flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Gemini API Key가 등록되지 않았습니다.</span>
            </div>
            <button
              type="button"
              onClick={() => setSettingsModalOpen(true, 'gemini')}
              className="px-2.5 py-1 rounded bg-amber-600 text-white font-medium hover:bg-amber-700 shrink-0"
            >
              설정 열기
            </button>
          </div>
        )}

        {geminiWindow.selectedText && (
          <div className="space-y-1 shrink-0">
            <div className="flex items-center justify-between text-[11px] font-semibold opacity-65">
              <span>선택된 원문</span>
              <span className="font-mono font-normal">{selectedCharCount}자</span>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 max-h-20 overflow-y-auto whitespace-pre-wrap text-[11.5px] leading-relaxed">
              {geminiWindow.selectedText}
            </div>
          </div>
        )}

        {/* 질의 목적 모드 선택 */}
        <div className="space-y-1 shrink-0">
          <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80">
            {PURPOSE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPurpose(opt.id)}
                className={`py-1.5 px-2 rounded-md text-[11px] font-medium transition-colors ${
                  purpose === opt.id
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="text-[11px] opacity-60 px-0.5">{activePurposeInfo.hint}</div>
        </div>

        {/* 프리셋 버튼 */}
        <div className="flex flex-wrap gap-1.5 shrink-0">
          {PROMPT_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              disabled={loading || !hasApiKey}
              onClick={() => {
                setPurpose(preset.purpose);
                setPrompt(preset.prompt);
                void runAsk(preset.prompt, preset.purpose);
              }}
              className="px-2.5 py-1 rounded-full text-[11px] border border-slate-300 dark:border-slate-700 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-40 transition-colors"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* 프롬프트 입력 */}
        <div className="space-y-1.5 shrink-0">
          <textarea
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                void runAsk();
              }
            }}
            placeholder={
              purpose === 'replace'
                ? `원문과 유사한 길이로 다듬을 방향을 입력하세요 (${modKey}+Enter)`
                : purpose === 'annotate'
                  ? `문단 아래 부연 설명에 담을 요청을 입력하세요 (${modKey}+Enter)`
                  : `Gemini에게 요청할 내용을 입력하세요 (${modKey}+Enter)`
            }
            className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 resize-none focus:outline-none focus:border-blue-500"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] opacity-55">
              {modKey}+Enter로 전송 · 모서리 드래그로 크기 조절
            </span>
            <button
              type="button"
              disabled={loading || !prompt.trim() || !hasApiKey}
              onClick={() => void runAsk()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 text-white font-medium hover:bg-blue-700 disabled:opacity-40"
            >
              {loading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>{loading ? '응답 생성 중...' : '질문하기'}</span>
            </button>
          </div>
        </div>

        {errorMessage && (
          <div className="p-2.5 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 whitespace-pre-wrap break-words overflow-y-auto max-h-40 shrink-0">
            {errorMessage}
          </div>
        )}

        {/* 로딩 중 스켈레톤 안내 */}
        {loading && !responseHtml && (
          <div className="flex-1 min-h-[140px] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin text-blue-600 dark:text-blue-400" />
            <span className="text-xs font-medium">Gemini가 응답을 작성하고 있습니다...</span>
          </div>
        )}

        {/* 사용자가 응답 전에 수동으로 창을 크게 늘렸을 때 빈 공간 대신 안내 카드 표시 */}
        {!loading && !responseHtml && !errorMessage && (hasManualHeight || isExpanded) && (
          <div className="flex-1 min-h-[120px] rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/40 flex flex-col items-center justify-center gap-1.5 text-center px-6 text-slate-500 dark:text-slate-400">
            <Sparkles className="w-4 h-4 opacity-60" />
            <div className="text-xs font-medium">질문을 입력하거나 위 프리셋을 선택하십시오</div>
            <div className="text-[11px] opacity-75">
              응답이 도착하면 이 영역에 Markdown으로 표시되며 원문 대체 또는 문단 하단 부연 설명으로 바로 반영할 수 있습니다.
            </div>
          </div>
        )}

        {/* 응답 표시 영역: 창 크기에 따라 가변 확장 */}
        {responseHtml && (
          <div className="flex flex-col gap-1.5 flex-1 min-h-0">
            <div className="flex items-center justify-between text-[11px] font-semibold opacity-70 shrink-0">
              <span>
                Gemini 응답 (
                {responsePurpose === 'replace'
                  ? '대체용 수정안'
                  : responsePurpose === 'annotate'
                    ? '문단 하단 부연 설명'
                    : '일반 응답'}
                )
              </span>
              {selectedCharCount > 0 && (
                <span className="font-mono font-normal">
                  원문 {selectedCharCount}자 → 응답 {responseCharCount}자
                </span>
              )}
            </div>
            <div
              className="md-viewer-content text-[13px] p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 flex-1 min-h-0 overflow-y-auto"
              dangerouslySetInnerHTML={{ __html: responseHtml }}
            />
          </div>
        )}
      </div>

      {/* 하단 액션 바 */}
      {responseText && (
        <div className="px-3.5 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-2 shrink-0 text-xs">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? '복사됨' : '복사'}</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleApply('append')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-medium ${
                !isReplacePrimary
                  ? 'bg-blue-600 text-white hover:bg-blue-700'
                  : 'border border-blue-500 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40'
              }`}
              title="선택 문구가 속한 문단의 마지막 아래에 부연 설명 카드를 첨부"
            >
              <BookMarked className="w-3.5 h-3.5" />
              <span>문단 아래에 첨부</span>
            </button>
            <button
              type="button"
              onClick={() => handleApply('replace')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-medium ${
                isReplacePrimary
                  ? 'bg-blue-600 text-white hover:bg-blue-700'
                  : 'border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              title="선택 영역을 유사 길이 수정안으로 대체"
            >
              <Replace className="w-3.5 h-3.5" />
              <span>선택 영역 대체</span>
            </button>
          </div>
        </div>
      )}

      {/* 가장자리 및 모서리 리사이즈 핸들 */}
      <div
        onPointerDown={(e) => handleResizeStart('e', e)}
        className="absolute top-2 bottom-3 right-0 w-1.5 cursor-ew-resize"
        aria-hidden="true"
      />
      <div
        onPointerDown={(e) => handleResizeStart('w', e)}
        className="absolute top-2 bottom-3 left-0 w-1.5 cursor-ew-resize"
        aria-hidden="true"
      />
      <div
        onPointerDown={(e) => handleResizeStart('s', e)}
        className="absolute bottom-0 left-3 right-3 h-1.5 cursor-ns-resize"
        aria-hidden="true"
      />
      <div
        onPointerDown={(e) => handleResizeStart('sw', e)}
        className="absolute bottom-0 left-0 w-3.5 h-3.5 cursor-nesw-resize"
        aria-hidden="true"
      />
      <div
        onPointerDown={(e) => handleResizeStart('se', e)}
        className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize flex items-end justify-end p-0.5 text-slate-400 hover:text-blue-500"
        title="드래그하여 창 크기 조절"
        aria-label="드래그하여 창 크기 조절"
      >
        <svg viewBox="0 0 10 10" className="w-2.5 h-2.5" aria-hidden="true">
          <path
            d="M9 1L1 9M9 5L5 9"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      </div>
    </div>
  );
};
