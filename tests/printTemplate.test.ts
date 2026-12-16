import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ExportOptions } from '@shared/types';
import { buildPrintableHtml } from '../src/main/exporters/printTemplate';

describe('printTemplate', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'markdown-shelf print-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('KaTeX 폰트와 Mermaid 스크립트를 표준 file:/// URL로 삽입하며 슬래시 중복(file:////)을 만들지 않는다', async () => {
    const docPath = path.join(tempDir, 'math-mermaid.md');
    const rawContent = [
      '# 수식 및 다이어그램',
      '',
      '인라인 수식 $E = mc^2$ 테스트',
      '',
      '```mermaid',
      'flowchart LR',
      '  A --> B',
      '```'
    ].join('\n');

    const options: ExportOptions = {
      format: 'pdf',
      mode: 'single',
      filePaths: [docPath],
      outputPath: path.join(tempDir, 'out.pdf'),
      pageSize: 'A4',
      orientation: 'portrait',
      marginMm: 15,
      includeToc: true,
      includeHeaderFooter: true
    };

    const { html, documentTitle } = await buildPrintableHtml(
      [{ filePath: docPath, rawContent }],
      options,
      [tempDir]
    );

    expect(documentTitle).toBe('수식 및 다이어그램');
    expect(html).toContain('katex');
    expect(html).toContain('mermaid.min.js');
    expect(html).toContain('file:///');
    expect(html).not.toContain('file:////');
  });
});
