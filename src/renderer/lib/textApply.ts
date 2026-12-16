export interface TextReplaceResult {
  nextContent: string;
  matched: boolean;
}

export interface TextInsertResult {
  nextContent: string;
  insertedAtSelection: boolean;
}

const INLINE_SYNTAX_CHARS = new Set(['*', '_', '`', '~']);

interface NormalizedIndexMap {
  text: string;
  indices: number[];
}

/**
 * 인라인 Markdown 서식 기호(*, _, `, ~)를 제외하고 연속 공백을 단일 공백으로 축약하면서
 * 각 정규화 문자의 원본 문자열 인덱스를 매핑한다.
 */
function buildNormalizedIndexMap(source: string): NormalizedIndexMap {
  const chars: string[] = [];
  const indices: number[] = [];
  let inWhitespace = true;

  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (INLINE_SYNTAX_CHARS.has(ch)) {
      continue;
    }
    if (/\s/.test(ch)) {
      if (!inWhitespace) {
        chars.push(' ');
        indices.push(i);
        inWhitespace = true;
      }
      continue;
    }
    chars.push(ch);
    indices.push(i);
    inWhitespace = false;
  }

  if (chars.length > 0 && chars[chars.length - 1] === ' ') {
    chars.pop();
    indices.pop();
  }

  return { text: chars.join(''), indices };
}

/**
 * 선택된 렌더링 텍스트와 일치하는 원본 Markdown 구간(start~end)을 탐색한다.
 * 정확 일치를 우선하며, 인라인 서식 기호·공백 차이로 불일치하는 경우 인덱스 매핑 기반 정규화 매칭을 수행한다.
 */
function findSelectionSpan(markdown: string, selectedText: string): { start: number; end: number } | null {
  const trimmed = selectedText.trim();
  if (!trimmed) {
    return null;
  }

  const exactIdx = markdown.indexOf(trimmed);
  if (exactIdx !== -1) {
    let start = exactIdx;
    let end = exactIdx + trimmed.length;
    while (
      start > 0 &&
      end < markdown.length &&
      INLINE_SYNTAX_CHARS.has(markdown[start - 1]) &&
      markdown[start - 1] === markdown[end]
    ) {
      start -= 1;
      end += 1;
    }
    return { start, end };
  }

  const normalizedMd = buildNormalizedIndexMap(markdown);
  const normalizedSel = buildNormalizedIndexMap(trimmed);
  if (normalizedSel.text.length < 2) {
    return null;
  }

  const hitIdx = normalizedMd.text.indexOf(normalizedSel.text);
  if (hitIdx === -1) {
    return null;
  }

  let start = normalizedMd.indices[hitIdx];
  let end = normalizedMd.indices[hitIdx + normalizedSel.text.length - 1] + 1;

  while (
    start > 0 &&
    end < markdown.length &&
    INLINE_SYNTAX_CHARS.has(markdown[start - 1]) &&
    markdown[start - 1] === markdown[end]
  ) {
    start -= 1;
    end += 1;
  }

  return { start, end };
}

/**
 * 활성 문서 본문에서 선택된 영역을 새 텍스트(Gemini 응답)로 대체한다.
 */
export function applyReplacementToMarkdown(
  markdown: string,
  selectedText: string,
  replacement: string
): TextReplaceResult {
  const span = findSelectionSpan(markdown, selectedText);
  if (!span) {
    return { nextContent: markdown, matched: false };
  }
  const nextContent =
    markdown.slice(0, span.start) + replacement.trim() + markdown.slice(span.end);
  return { nextContent, matched: true };
}

export interface FootnoteInsertResult {
  nextContent: string;
  insertedAtSelection: boolean;
  footnoteNumber: number;
}

function formatQuoteLabel(selectedText: string): string {
  const singleLine = selectedText
    .replace(/\s+/g, ' ')
    .replace(/[*_`~[\]()]/g, '')
    .trim();
  if (singleLine.length <= 42) {
    return singleLine;
  }
  return `${singleLine.slice(0, 42)}…`;
}

function getLineBounds(text: string, pos: number): { start: number; end: number; line: string } {
  const clamped = Math.max(0, Math.min(text.length, pos));
  const prevNl = text.lastIndexOf('\n', Math.max(0, clamped - 1));
  const start = prevNl === -1 ? 0 : prevNl + 1;
  const nextNl = text.indexOf('\n', clamped);
  const end = nextNl === -1 ? text.length : nextNl;
  const line = text.slice(start, end).replace(/\r$/, '');
  return { start, end, line };
}

function isTableRowLine(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.includes('|') && (/^\|/.test(trimmed) || /\|$/.test(trimmed));
}

/**
 * 선택 구간이 끝나는 위치(pos)가 속한 문단(또는 표 블록)의 마지막 줄 끝 인덱스를 찾는다.
 */
function findParagraphEndIndex(markdown: string, pos: number): number {
  const current = getLineBounds(markdown, pos);
  const trimmedCurrent = current.line.trim();

  // 헤딩 줄이면 바로 그 줄 아래에 배치
  if (/^#{1,6}\s/.test(trimmedCurrent)) {
    return current.end;
  }

  // 표 내부 문구면 표가 끝나는 마지막 행 아래에 배치 (표 분할 방지)
  if (isTableRowLine(current.line)) {
    let cursorEnd = current.end;
    while (cursorEnd < markdown.length) {
      const next = getLineBounds(markdown, cursorEnd + 1);
      if (!isTableRowLine(next.line)) {
        break;
      }
      cursorEnd = next.end;
    }
    return cursorEnd;
  }

  // 일반 문단: 빈 줄, 다음 헤딩, 코드펜스, 수평선, 콜아웃/인용 시작 직전까지를 하나의 문단으로 간주
  let cursorEnd = current.end;
  while (cursorEnd < markdown.length) {
    const next = getLineBounds(markdown, cursorEnd + 1);
    const nextTrim = next.line.trim();
    if (
      nextTrim === '' ||
      /^#{1,6}\s/.test(nextTrim) ||
      /^```/.test(nextTrim) ||
      /^(---|\*\*\*|___)\s*$/.test(nextTrim) ||
      /^>\s*\[!/.test(nextTrim) ||
      isTableRowLine(next.line)
    ) {
      break;
    }
    cursorEnd = next.end;
  }
  return cursorEnd;
}

function stripOuterBlockquote(line: string): string {
  return line.replace(/^\s*>\s?/, '');
}

function formatParagraphAnnotationCallout(quoteLabel: string, annotation: string): string {
  const header = quoteLabel ? `> [!NOTE] 부연 설명 · ${quoteLabel}` : '> [!NOTE] 부연 설명';
  const lines = annotation
    .replace(/\r\n/g, '\n')
    .trim()
    .split('\n')
    .map((rawLine) => {
      // Gemini 응답이 자체적으로 인용 블록(> )을 포함한 경우 중첩 blockquote 강조 박스를 방지
      const unwrapped = stripOuterBlockquote(rawLine);
      return unwrapped.trim().length > 0 ? `> ${unwrapped}` : '>';
    });
  return [header, ...lines].join('\n');
}

/**
 * 선택된 문구가 속한 문단의 마지막 줄 바로 아래에 부연 설명 콜아웃 블록을 첨부한다.
 * 선택 영역을 원문에서 찾지 못하면 문서 말단에 첨부한다.
 */
export function applyFootnoteAnnotationToMarkdown(
  markdown: string,
  selectedText: string,
  annotation: string
): FootnoteInsertResult {
  const cleanAnnotation = annotation.trim();
  const quoteLabel = formatQuoteLabel(selectedText);
  const calloutBlock = formatParagraphAnnotationCallout(quoteLabel, cleanAnnotation);
  const span = findSelectionSpan(markdown, selectedText);

  if (span) {
    const paragraphEnd = findParagraphEndIndex(markdown, span.end);
    const before = markdown.slice(0, paragraphEnd).replace(/[ \t]+$/, '');
    const after = markdown.slice(paragraphEnd);
    const afterLeadingNewlines = after.startsWith('\n\n')
      ? after
      : after.startsWith('\n')
        ? `\n${after}`
        : after.length > 0
          ? `\n\n${after}`
          : '\n';
    const nextContent = `${before}\n\n${calloutBlock}${afterLeadingNewlines}`;
    return { nextContent, insertedAtSelection: true, footnoteNumber: 1 };
  }

  const trimmedEnd = markdown.trimEnd();
  const nextContent = trimmedEnd ? `${trimmedEnd}\n\n${calloutBlock}\n` : `${calloutBlock}\n`;
  return { nextContent, insertedAtSelection: false, footnoteNumber: 1 };
}

/**
 * 활성 문서 본문에서 선택된 영역이 끝나는 줄 바로 아래에 새 텍스트를 추가한다.
 * 선택 영역을 원문에서 특정할 수 없으면 문서 말단에 추가한다.
 */
export function applyInsertionToMarkdown(
  markdown: string,
  selectedText: string,
  insertion: string
): TextInsertResult {
  const cleanInsert = insertion.trim();
  const span = findSelectionSpan(markdown, selectedText);

  if (span) {
    const lineEndIdx = markdown.indexOf('\n', span.end);
    const insertPos = lineEndIdx === -1 ? markdown.length : lineEndIdx;
    const before = markdown.slice(0, insertPos);
    const after = markdown.slice(insertPos);
    const nextContent = `${before}\n\n${cleanInsert}${after.startsWith('\n') ? after : `\n${after}`}`;
    return { nextContent, insertedAtSelection: true };
  }

  const trimmedEnd = markdown.trimEnd();
  const nextContent = trimmedEnd ? `${trimmedEnd}\n\n${cleanInsert}\n` : `${cleanInsert}\n`;
  return { nextContent, insertedAtSelection: false };
}
