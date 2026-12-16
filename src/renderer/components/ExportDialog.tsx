import React, { useEffect, useState } from 'react';
import { Download, Loader2, X } from 'lucide-react';
import type { ExportFormat, ExportMode, PageOrientation, PageSizeOption } from '@shared/types';
import { useAppStore } from '../store/useAppStore';

export const ExportDialog: React.FC = () => {
  const {
    exportDialogOpen,
    setExportDialogOpen,
    activeDocument,
    selectedExportPaths,
    exportProgress,
    setExportProgress,
    showToast
  } = useAppStore();

  const [format, setFormat] = useState<ExportFormat>('pdf');
  const [mode, setMode] = useState<ExportMode>('single');
  const [pageSize, setPageSize] = useState<PageSizeOption>('A4');
  const [orientation, setOrientation] = useState<PageOrientation>('portrait');
  const [marginMm, setMarginMm] = useState<number>(15);
  const [includeToc, setIncludeToc] = useState<boolean>(true);
  const [includeHeaderFooter, setIncludeHeaderFooter] = useState<boolean>(true);
  const [mergedTitle, setMergedTitle] = useState<string>('통합 문서');
  const [activeJobId, setActiveJobId] = useState<string | null>(null);

  useEffect(() => {
    if (exportDialogOpen) {
      if (selectedExportPaths.length > 1) {
        setMode('batch');
      } else {
        setMode('single');
      }
      setExportProgress(null);
      setActiveJobId(null);
    }
  }, [exportDialogOpen, selectedExportPaths.length, setExportProgress]);

  if (!exportDialogOpen) {
    return null;
  }

  const targetFiles =
    mode === 'single'
      ? activeDocument
        ? [activeDocument.filePath]
        : selectedExportPaths.slice(0, 1)
      : selectedExportPaths.length > 0
        ? selectedExportPaths
        : activeDocument
          ? [activeDocument.filePath]
          : [];

  const isRunning = exportProgress?.status === 'running';

  const handleStartExport = async (): Promise<void> => {
    if (targetFiles.length === 0) {
      showToast('error', '내보낼 문서가 없습니다.');
      return;
    }

    const defaultName =
      mode === 'merge'
        ? mergedTitle.trim() || 'merged-document'
        : activeDocument?.metadata.title || 'document';

    const outputPath = await window.mdApi.pickExportOutput(format, mode, defaultName);
    if (!outputPath) {
      return;
    }

    try {
      const { jobId } = await window.mdApi.startExport({
        format,
        mode,
        filePaths: targetFiles,
        outputPath,
        pageSize,
        orientation,
        marginMm,
        includeToc,
        includeHeaderFooter,
        mergedTitle: mode === 'merge' ? mergedTitle.trim() : undefined
      });
      setActiveJobId(jobId);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '내보내기 시작 실패');
    }
  };

  const handleCancel = async (): Promise<void> => {
    if (activeJobId) {
      await window.mdApi.cancelExport(activeJobId);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold">문서 내보내기 (PDF / DOCX)</h2>
          <button
            type="button"
            disabled={isRunning}
            onClick={() => setExportDialogOpen(false)}
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-semibold text-slate-600 dark:text-slate-300">출력 형식</label>
              <select
                value={format}
                disabled={isRunning}
                onChange={(e) => setFormat(e.target.value as ExportFormat)}
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="pdf">PDF 문서 (.pdf)</option>
                <option value="docx">Word 문서 (.docx)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-600 dark:text-slate-300">작업 범위</label>
              <select
                value={mode}
                disabled={isRunning}
                onChange={(e) => setMode(e.target.value as ExportMode)}
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="single">현재 문서 단일 내보내기 (1건)</option>
                <option value="batch" disabled={selectedExportPaths.length === 0}>
                  선택 문서 일괄 개별 저장 ({selectedExportPaths.length}건)
                </option>
                <option value="merge" disabled={selectedExportPaths.length < 2}>
                  선택 문서 1개 파일로 병합 ({selectedExportPaths.length}건)
                </option>
              </select>
            </div>
          </div>

          {mode === 'merge' && (
            <div className="space-y-1">
              <label className="font-semibold text-slate-600 dark:text-slate-300">
                병합 문서 제목
              </label>
              <input
                type="text"
                value={mergedTitle}
                disabled={isRunning}
                onChange={(e) => setMergedTitle(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="font-semibold text-slate-600 dark:text-slate-300">용지 크기</label>
              <select
                value={pageSize}
                disabled={isRunning}
                onChange={(e) => setPageSize(e.target.value as PageSizeOption)}
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="A4">A4</option>
                <option value="Letter">Letter</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-600 dark:text-slate-300">방향</label>
              <select
                value={orientation}
                disabled={isRunning}
                onChange={(e) => setOrientation(e.target.value as PageOrientation)}
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="portrait">세로</option>
                <option value="landscape">가로</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-600 dark:text-slate-300">여백 (mm)</label>
              <input
                type="number"
                min={5}
                max={40}
                value={marginMm}
                disabled={isRunning}
                onChange={(e) => setMarginMm(Math.max(5, Math.min(40, Number(e.target.value) || 15)))}
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-1">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeToc}
                disabled={isRunning}
                onChange={(e) => setIncludeToc(e.target.checked)}
                className="accent-blue-600"
              />
              <span>문서 상단에 목차(TOC) 포함</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeHeaderFooter}
                disabled={isRunning}
                onChange={(e) => setIncludeHeaderFooter(e.target.checked)}
                className="accent-blue-600"
              />
              <span>머리글(문서 제목) 및 바닥글(페이지 번호) 표시</span>
            </label>
          </div>

          <div className="p-2.5 rounded bg-slate-50 dark:bg-slate-800/70 text-[11px] text-slate-600 dark:text-slate-300">
            대상 파일: <span className="font-semibold">{targetFiles.length}건</span>
          </div>

          {exportProgress && (
            <div className="space-y-1.5 p-3 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60">
              <div className="flex items-center justify-between">
                <span className="font-medium">
                  {exportProgress.status === 'running' &&
                    `변환 중: ${exportProgress.currentFile} (${exportProgress.completedCount}/${exportProgress.totalCount})`}
                  {exportProgress.status === 'completed' &&
                    `완료됨 (${exportProgress.outputPaths.length}개 파일 생성)`}
                  {exportProgress.status === 'cancelled' && '취소되었습니다.'}
                  {exportProgress.status === 'error' && `오류: ${exportProgress.errorMessage}`}
                </span>
                {exportProgress.status === 'running' && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                )}
              </div>
              <div className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    exportProgress.status === 'error'
                      ? 'bg-red-500'
                      : exportProgress.status === 'completed'
                        ? 'bg-emerald-500'
                        : 'bg-blue-600'
                  }`}
                  style={{
                    width: `${
                      exportProgress.totalCount > 0
                        ? Math.round(
                            (exportProgress.completedCount / exportProgress.totalCount) * 100
                          )
                        : 0
                    }%`
                  }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
          {isRunning ? (
            <button
              type="button"
              onClick={() => void handleCancel()}
              className="px-3 py-1.5 text-xs font-medium rounded border border-red-400 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
            >
              작업 취소
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setExportDialogOpen(false)}
                className="px-3 py-1.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                닫기
              </button>
              <button
                type="button"
                disabled={targetFiles.length === 0}
                onClick={() => void handleStartExport()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                <span>저장 경로 선택 후 내보내기</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
