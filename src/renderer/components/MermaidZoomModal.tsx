import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize2, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { isMacPlatform } from '../lib/platform';
import { useAppStore } from '../store/useAppStore';

interface MermaidZoomModalProps {
  svgHtml: string | null;
  onClose: () => void;
}

const MIN_SCALE = 0.2;
const MAX_SCALE = 8;
const STEP_RATIO = 1.25;

function clampScale(value: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, value));
}

function getSvgNaturalSize(svgEl: SVGSVGElement): { width: number; height: number } {
  const vb = svgEl.viewBox?.baseVal;
  if (vb && vb.width > 0 && vb.height > 0) {
    return { width: vb.width, height: vb.height };
  }
  const rect = svgEl.getBoundingClientRect();
  return { width: rect.width, height: rect.height };
}

export const MermaidZoomModal: React.FC<MermaidZoomModalProps> = ({ svgHtml, onClose }) => {
  const runtimePlatform = useAppStore((s) => s.runtimeInfo?.platform);
  const isMac = isMacPlatform(runtimePlatform);
  const [scale, setScale] = useState<number>(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const svgHostRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{
    mouseX: number;
    mouseY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const resetView = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const fitToViewport = useCallback(() => {
    const viewport = viewportRef.current;
    const svgEl = svgHostRef.current?.querySelector('svg');
    if (!viewport || !svgEl) {
      resetView();
      return;
    }

    const { width, height } = getSvgNaturalSize(svgEl);
    if (width <= 0 || height <= 0) {
      resetView();
      return;
    }

    const availW = Math.max(200, viewport.clientWidth - 80);
    const availH = Math.max(200, viewport.clientHeight - 80);
    const nextScale = clampScale(Math.min(availW / width, availH / height));
    setScale(nextScale);
    setOffset({ x: 0, y: 0 });
  }, [resetView]);

  const zoomIn = useCallback(() => {
    setScale((prev) => clampScale(prev * STEP_RATIO));
  }, []);

  const zoomOut = useCallback(() => {
    setScale((prev) => clampScale(prev / STEP_RATIO));
  }, []);

  // 모달 열릴 때 SVG 원본 픽셀 크기를 고정하고 화면 맞춤 배율 적용
  useEffect(() => {
    if (!svgHtml) return;
    setScale(1);
    setOffset({ x: 0, y: 0 });

    const frameId = requestAnimationFrame(() => {
      const viewport = viewportRef.current;
      const svgEl = svgHostRef.current?.querySelector('svg');
      if (!viewport || !svgEl) return;

      const { width, height } = getSvgNaturalSize(svgEl);
      if (width > 0 && height > 0) {
        svgEl.style.maxWidth = 'none';
        svgEl.style.width = `${width}px`;
        svgEl.style.height = `${height}px`;

        const availW = Math.max(200, viewport.clientWidth - 80);
        const availH = Math.max(200, viewport.clientHeight - 80);
        const fitted = clampScale(Math.min(availW / width, availH / height));
        setScale(fitted);
        setOffset({ x: 0, y: 0 });
      }
    });

    return () => cancelAnimationFrame(frameId);
  }, [svgHtml]);

  useEffect(() => {
    if (!svgHtml) return;

    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        zoomIn();
      } else if (e.key === '-') {
        e.preventDefault();
        zoomOut();
      } else if (e.key === '0') {
        e.preventDefault();
        resetView();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [svgHtml, onClose, zoomIn, zoomOut, resetView]);

  if (!svgHtml) {
    return null;
  }

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>): void => {
    e.preventDefault();
    const viewport = viewportRef.current;
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    const nextScale = clampScale(scale * factor);
    if (nextScale === scale) return;

    if (viewport) {
      const vpRect = viewport.getBoundingClientRect();
      const cursorX = e.clientX - (vpRect.left + vpRect.width / 2);
      const cursorY = e.clientY - (vpRect.top + vpRect.height / 2);
      const ratio = nextScale / scale;
      setOffset({
        x: cursorX - (cursorX - offset.x) * ratio,
        y: cursorY - (cursorY - offset.y) * ratio
      });
    }
    setScale(nextScale);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      originX: offset.x,
      originY: offset.y
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (!dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.mouseX;
    const dy = e.clientY - dragStartRef.current.mouseY;
    setOffset({
      x: dragStartRef.current.originX + dx,
      y: dragStartRef.current.originY + dy
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (dragStartRef.current) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      dragStartRef.current = null;
      setIsDragging(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-[2px] flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="Mermaid 다이어그램 확대 보기"
    >
      <div
        className={`app-titlebar-no-drag h-12 flex items-center justify-between bg-slate-900 text-slate-100 border-b border-slate-700 select-none shrink-0 ${
          isMac ? 'pl-20 pr-4' : 'px-4'
        }`}
      >
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold">Mermaid 다이어그램 확대 보기</span>
          <span className="text-slate-400">
            (마우스 휠: 커서 기준 확대/축소 · 드래그: 이동 · 더블클릭: 화면 맞춤 · Esc: 닫기)
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={zoomOut}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
            title="축소 (-)"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="w-14 text-center text-xs font-mono tabular-nums">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={zoomIn}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
            title="확대 (+)"
          >
            <ZoomIn className="w-4 h-4" />
          </button>

          <div className="w-px h-5 bg-slate-700 mx-1" />

          <button
            type="button"
            onClick={fitToViewport}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
            title="화면에 맞춤"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>화면 맞춤</span>
          </button>
          <button
            type="button"
            onClick={resetView}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
            title="100% 원본 크기 (0)"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>100%</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setScale(2);
              setOffset({ x: 0, y: 0 });
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
            title="200% 확대"
          >
            <span>200%</span>
          </button>

          <div className="w-px h-5 bg-slate-700 mx-1" />

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded bg-slate-800 hover:bg-red-600 text-slate-200"
            title="닫기 (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        ref={viewportRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={fitToViewport}
        className={`flex-1 overflow-hidden relative flex items-center justify-center app-surface-main ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <div
          ref={svgHostRef}
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
            transformOrigin: 'center center'
          }}
          className="md-mermaid-zoom-canvas select-none"
          dangerouslySetInnerHTML={{ __html: svgHtml }}
        />
      </div>
    </div>
  );
};
