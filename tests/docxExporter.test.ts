import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ExportOptions } from '@shared/types';
import { generateDocxBuffer } from '../src/main/exporters/docxExporter';

describe('docxExporter', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'markdown-shelf-docx-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('단일 및 병합 문서를 유효한 OOXML(.docx) ZIP 바이너리로 생성한다', async () => {
    const doc1Path = path.join(tempDir, 'one.md');
    const doc2Path = path.join(tempDir, 'two.md');

    const md1 = [
      '# 1장 개요',
      '',
      '일반 문단과 **굵은 글씨**, *기울임*, `inlineCode`, [링크](https://example.com).',
      '',
      '- [x] 완료 항목',
      '- [ ] 미완료 항목',
      '',
      '| 항목 | 설명 |',
      '| --- | --- |',
      '| PDF | Chromium printToPDF |',
      '| DOCX | remark AST 변환 |',
      '',
      '> 인용구 테스트 문장',
      '',
      '```ts',
      'const value: number = 42;',
      '```'
    ].join('\n');

    const md2 = '# 2장 세부 절차\n\n1. 첫 번째 단계\n2. 두 번째 단계\n';

    const options: ExportOptions = {
      format: 'docx',
      mode: 'merge',
      filePaths: [doc1Path, doc2Path],
      outputPath: path.join(tempDir, 'merged.docx'),
      pageSize: 'A4',
      orientation: 'portrait',
      marginMm: 15,
      includeToc: true,
      includeHeaderFooter: true,
      mergedTitle: '통합 설계 문서'
    };

    const buffer = await generateDocxBuffer(
      [
        { filePath: doc1Path, rawContent: md1 },
        { filePath: doc2Path, rawContent: md2 }
      ],
      options,
      [tempDir]
    );

    // OOXML .docx는 PK\x03\x04 ZIP 시그니처로 시작한다.
    expect(buffer.length).toBeGreaterThan(2000);
    expect(buffer[0]).toBe(0x50);
    expect(buffer[1]).toBe(0x4b);
    expect(buffer[2]).toBe(0x03);
    expect(buffer[3]).toBe(0x04);
  });
});
