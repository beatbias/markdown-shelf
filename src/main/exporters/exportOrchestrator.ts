import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { ExportOptions, ExportProgressEvent } from '@shared/types';
import { isPathWithinAnyRoot, normalizeAbsolutePath } from '@shared/pathGuard';
import { exportDocumentsToPdf } from './pdfExporter';
import { exportDocumentsToDocx } from './docxExporter';
import type { PrintableDocumentInput } from './printTemplate';

function resolveUniqueFilePath(dirPath: string, baseName: string, ext: string): string {
  const sanitized = baseName.replace(/[<>:"/\\|?*]/g, '_').trim() || 'document';
  let candidate = path.join(dirPath, `${sanitized}.${ext}`);
  let suffix = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dirPath, `${sanitized} (${suffix}).${ext}`);
    suffix += 1;
  }
  return candidate;
}

export class ExportOrchestrator {
  private readonly activeJobs = new Map<string, AbortController>();

  constructor(
    private readonly getAllowedRoots: () => string[],
    private readonly onProgress: (event: ExportProgressEvent) => void
  ) {}

  startExport(options: ExportOptions): string {
    if (options.filePaths.length === 0) {
      throw new Error('내보낼 문서가 선택되지 않았습니다.');
    }

    const jobId = crypto.randomUUID();
    const controller = new AbortController();
    this.activeJobs.set(jobId, controller);

    void this.runJob(jobId, options, controller.signal).finally(() => {
      this.activeJobs.delete(jobId);
    });

    return jobId;
  }

  cancelExport(jobId: string): void {
    const controller = this.activeJobs.get(jobId);
    if (controller) {
      controller.abort();
    }
  }

  private loadValidatedDocs(
    filePaths: readonly string[],
    allowedRoots: readonly string[]
  ): PrintableDocumentInput[] {
    return filePaths.map((rawPath) => {
      const normalized = normalizeAbsolutePath(rawPath);
      if (!isPathWithinAnyRoot(normalized, allowedRoots)) {
        throw new Error(`허용되지 않은 문서 경로입니다: ${normalized}`);
      }
      if (!fs.existsSync(normalized)) {
        throw new Error(`문서 파일을 찾을 수 없습니다: ${normalized}`);
      }
      return {
        filePath: normalized,
        rawContent: fs.readFileSync(normalized, 'utf8')
      };
    });
  }

  private async runJob(
    jobId: string,
    options: ExportOptions,
    signal: AbortSignal
  ): Promise<void> {
    const allowedRoots = this.getAllowedRoots();
    const outputPaths: string[] = [];

    try {
      const docs = this.loadValidatedDocs(options.filePaths, allowedRoots);

      if (options.mode === 'batch') {
        const targetDir = normalizeAbsolutePath(options.outputPath);
        if (!fs.existsSync(targetDir)) {
          fs.mkdirSync(targetDir, { recursive: true });
        }

        for (let i = 0; i < docs.length; i += 1) {
          if (signal.aborted) {
            this.onProgress({
              jobId,
              status: 'cancelled',
              completedCount: i,
              totalCount: docs.length,
              currentFile: path.basename(docs[i].filePath),
              outputPaths
            });
            return;
          }

          const doc = docs[i];
          const baseName = path.basename(doc.filePath, path.extname(doc.filePath));
          this.onProgress({
            jobId,
            status: 'running',
            completedCount: i,
            totalCount: docs.length,
            currentFile: path.basename(doc.filePath),
            outputPaths
          });

          const outFile = resolveUniqueFilePath(targetDir, baseName, options.format);
          if (options.format === 'pdf') {
            await exportDocumentsToPdf([doc], outFile, options, allowedRoots, signal);
          } else {
            await exportDocumentsToDocx([doc], outFile, options, allowedRoots, signal);
          }
          outputPaths.push(outFile);
        }

        this.onProgress({
          jobId,
          status: 'completed',
          completedCount: docs.length,
          totalCount: docs.length,
          currentFile: '',
          outputPaths
        });
        return;
      }

      // single 또는 merge 모드
      const targetFile = normalizeAbsolutePath(options.outputPath);
      this.onProgress({
        jobId,
        status: 'running',
        completedCount: 0,
        totalCount: 1,
        currentFile: path.basename(targetFile),
        outputPaths
      });

      const targetDocs = options.mode === 'single' ? [docs[0]] : docs;
      if (options.format === 'pdf') {
        await exportDocumentsToPdf(targetDocs, targetFile, options, allowedRoots, signal);
      } else {
        await exportDocumentsToDocx(targetDocs, targetFile, options, allowedRoots, signal);
      }

      outputPaths.push(targetFile);
      this.onProgress({
        jobId,
        status: 'completed',
        completedCount: 1,
        totalCount: 1,
        currentFile: path.basename(targetFile),
        outputPaths
      });
    } catch (err) {
      const cancelled = signal.aborted;
      this.onProgress({
        jobId,
        status: cancelled ? 'cancelled' : 'error',
        completedCount: outputPaths.length,
        totalCount: options.mode === 'batch' ? options.filePaths.length : 1,
        currentFile: '',
        outputPaths,
        errorMessage: cancelled
          ? '사용자에 의해 취소되었습니다.'
          : err instanceof Error
            ? err.message
            : '내보내기 중 알 수 없는 오류가 발생했습니다.'
      });
    }
  }
}
