import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { BrowserWindow } from 'electron';
import type { ExportOptions } from '@shared/types';
import { buildPrintableHtml, type PrintableDocumentInput } from './printTemplate';

function mmToInches(mm: number): number {
  return Math.max(0, mm) / 25.4;
}

function escapeHeaderText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export async function exportDocumentsToPdf(
  docs: readonly PrintableDocumentInput[],
  outputPdfPath: string,
  options: ExportOptions,
  allowedRoots: readonly string[],
  signal?: AbortSignal
): Promise<void> {
  if (signal?.aborted) {
    throw new Error('내보내기가 취소되었습니다.');
  }

  const { html, documentTitle } = await buildPrintableHtml(docs, options, allowedRoots);
  const tempHtmlPath = path.join(os.tmpdir(), `markdown-shelf-print-${crypto.randomUUID()}.html`);
  fs.writeFileSync(tempHtmlPath, html, 'utf8');

  const win = new BrowserWindow({
    show: false,
    width: 1024,
    height: 1400,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  try {
    await win.loadFile(tempHtmlPath);

    // Mermaid 다이어그램 및 폰트 로딩 완료 대기 (최대 10초)
    const startMs = Date.now();
    while (Date.now() - startMs < 10_000) {
      if (signal?.aborted) {
        throw new Error('내보내기가 취소되었습니다.');
      }
      const ready = (await win.webContents.executeJavaScript(
        'Boolean(window.__MD_EXPORT_READY__)'
      )) as boolean;
      if (ready) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    if (signal?.aborted) {
      throw new Error('내보내기가 취소되었습니다.');
    }

    const marginInch = mmToInches(options.marginMm);
    const pdfBuffer = await win.webContents.printToPDF({
      pageSize: options.pageSize,
      landscape: options.orientation === 'landscape',
      printBackground: true,
      margins: {
        top: options.includeHeaderFooter ? Math.max(marginInch, 0.65) : marginInch,
        bottom: options.includeHeaderFooter ? Math.max(marginInch, 0.65) : marginInch,
        left: marginInch,
        right: marginInch
      },
      displayHeaderFooter: options.includeHeaderFooter,
      headerTemplate: options.includeHeaderFooter
        ? `<div style="width:100%;font-size:8px;color:#6b7280;padding:0 24px;display:flex;justify-content:space-between;font-family:'Apple SD Gothic Neo','Malgun Gothic',sans-serif;">
            <span>${escapeHeaderText(documentTitle)}</span>
            <span class="date"></span>
          </div>`
        : '<span></span>',
      footerTemplate: options.includeHeaderFooter
        ? `<div style="width:100%;font-size:8px;color:#6b7280;padding:0 24px;text-align:right;font-family:'Apple SD Gothic Neo','Malgun Gothic',sans-serif;">
            <span class="pageNumber"></span> / <span class="totalPages"></span>
          </div>`
        : '<span></span>'
    });

    const outDir = path.dirname(outputPdfPath);
    if (!fs.existsSync(outDir)) {
      fs.mkdirSync(outDir, { recursive: true });
    }
    fs.writeFileSync(outputPdfPath, pdfBuffer);
  } finally {
    if (!win.isDestroyed()) {
      win.destroy();
    }
    try {
      if (fs.existsSync(tempHtmlPath)) {
        fs.unlinkSync(tempHtmlPath);
      }
    } catch {
      // 임시 파일 정리 실패 무시
    }
  }
}
