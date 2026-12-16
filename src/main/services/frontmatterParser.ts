import crypto from 'crypto';
import path from 'path';
import matter from 'gray-matter';

export interface ParsedMarkdownMeta {
  title: string;
  bodyContent: string;
  frontmatter: Record<string, unknown>;
  frontmatterTags: string[];
  frontmatterCategory: string | null;
  plainText: string;
  contentHash: string;
}

function normalizeTagList(rawTags: unknown): string[] {
  const items: string[] = [];
  if (Array.isArray(rawTags)) {
    for (const item of rawTags) {
      if (typeof item === 'string' || typeof item === 'number') {
        const trimmed = String(item).trim();
        if (trimmed) {
          items.push(trimmed);
        }
      }
    }
  } else if (typeof rawTags === 'string') {
    for (const part of rawTags.split(/[,;]+/)) {
      const trimmed = part.trim();
      if (trimmed) {
        items.push(trimmed);
      }
    }
  }
  return Array.from(new Set(items));
}

function extractFirstHeading(markdownBody: string): string | null {
  const lines = markdownBody.split(/\r?\n/);
  let inCodeFence = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^(`{3,}|~{3,})/.test(trimmed)) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) {
      continue;
    }
    const match = trimmed.match(/^#\s+(.+?)\s*#*$/);
    if (match && match[1]) {
      return match[1].trim();
    }
  }
  return null;
}

/**
 * 검색 색인용 순수 텍스트를 추출한다.
 */
export function extractPlainText(markdownBody: string): string {
  return markdownBody
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[^\n]*\n?|\n?```/g, ' '))
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~|-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function computeContentHash(rawContent: string): string {
  return crypto.createHash('sha256').update(rawContent, 'utf8').digest('hex');
}

/**
 * 원본 마크다운 문자열에서 YAML Frontmatter를 읽기 전용으로 추출한다.
 * 파싱 오류가 발생해도 예외로 중단하지 않고 본문 전체를 원문으로 취급한다.
 */
export function parseMarkdownMetadata(rawContent: string, filePath: string): ParsedMarkdownMeta {
  let frontmatter: Record<string, unknown> = {};
  let bodyContent = rawContent;

  try {
    const parsed = matter(rawContent);
    if (parsed.data && typeof parsed.data === 'object') {
      frontmatter = parsed.data as Record<string, unknown>;
    }
    bodyContent = parsed.content;
  } catch {
    frontmatter = {};
    bodyContent = rawContent;
  }

  const fmTitle = typeof frontmatter.title === 'string' ? frontmatter.title.trim() : '';
  const fmCategoryRaw =
    typeof frontmatter.category === 'string'
      ? frontmatter.category.trim()
      : typeof frontmatter.categories === 'string'
        ? frontmatter.categories.trim()
        : '';

  const frontmatterTags = normalizeTagList(frontmatter.tags ?? frontmatter.tag);
  const fallbackName = path.basename(filePath, path.extname(filePath));
  const title = fmTitle || extractFirstHeading(bodyContent) || fallbackName;

  return {
    title,
    bodyContent,
    frontmatter,
    frontmatterTags,
    frontmatterCategory: fmCategoryRaw || null,
    plainText: extractPlainText(bodyContent),
    contentHash: computeContentHash(rawContent)
  };
}
