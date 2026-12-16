import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkRehype from 'remark-rehype';
import rehypeKatex from 'rehype-katex';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import rehypeStringify from 'rehype-stringify';
import type { Element, Parent, Root, Text } from 'hast';
import type { Highlighter } from 'shiki';
import type { TocHeading } from '@shared/types';
import { remarkHtmlBreaks } from '@shared/remarkHtmlBreaks';
import { remarkKoreanEmphasis } from '@shared/remarkKoreanEmphasis';
import { getThemePreset, type AppThemeId } from './themes';

export interface RenderedMarkdownResult {
  html: string;
  headings: TocHeading[];
}

const PRELOADED_LANGS = [
  'text',
  'markdown',
  'javascript',
  'typescript',
  'tsx',
  'jsx',
  'json',
  'html',
  'css',
  'python',
  'bash',
  'powershell',
  'sql',
  'yaml',
  'java',
  'c',
  'cpp',
  'csharp',
  'go',
  'rust',
  'xml',
  'diff'
] as const;

let highlighterPromise: Promise<Highlighter> | null = null;

function getHighlighterInstance(): Promise<Highlighter> {
  if (!highlighterPromise) {
    highlighterPromise = import('shiki').then(({ createHighlighter }) =>
      createHighlighter({
        themes: ['github-light', 'solarized-light', 'github-dark', 'nord', 'vitesse-dark'],
        langs: [...PRELOADED_LANGS]
      })
    );
  }
  return highlighterPromise;
}

const SANITIZE_SCHEMA: Parameters<typeof rehypeSanitize>[0] = {
  ...defaultSchema,
  tagNames: [
    ...(defaultSchema.tagNames ?? []),
    'math',
    'semantics',
    'mrow',
    'mi',
    'mo',
    'mn',
    'msup',
    'msub',
    'msubsup',
    'mfrac',
    'msqrt',
    'mroot',
    'mtext',
    'mspace',
    'mtable',
    'mtr',
    'mtd',
    'annotation',
    'svg',
    'path',
    'line'
  ],
  attributes: {
    ...defaultSchema.attributes,
    '*': [
      ...(defaultSchema.attributes?.['*'] ?? []),
      'className',
      'style',
      'aria-hidden',
      'ariaDescribedBy',
      'ariaLabel',
      'dataFootnotes',
      'dataFootnoteRef',
      'dataFootnoteBackref'
    ],
    code: [['className', /^language-./]],
    input: ['type', 'checked', 'disabled']
  }
};

function extractText(node: Element | Text): string {
  if (node.type === 'text') {
    return node.value;
  }
  return node.children
    .map((child) => {
      if (child.type === 'text' || child.type === 'element') {
        return extractText(child);
      }
      return '';
    })
    .join('');
}

function stripFrontmatter(raw: string): string {
  const match = raw.match(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/);
  return match ? raw.slice(match[0].length) : raw;
}

const CALLOUT_DEFAULT_TITLES: Record<string, string> = {
  note: '참고',
  tip: '팁',
  important: '중요',
  warning: '주의',
  caution: '경고'
};

function transformCalloutBlockquote(node: Element): void {
  const firstElIdx = node.children.findIndex((child) => child.type === 'element');
  if (firstElIdx === -1) return;
  const firstEl = node.children[firstElIdx];
  if (firstEl.type !== 'element' || firstEl.tagName !== 'p') return;
  if (firstEl.children.length === 0) return;

  const firstChild = firstEl.children[0];
  if (firstChild.type !== 'text') return;

  const match = firstChild.value.match(
    /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:[ \t]+([^\n]*))?(?:\r?\n|$)/i
  );
  if (!match) return;

  const kind = match[1].toLowerCase();
  const customTitle = match[2]?.trim() ?? '';
  const titleText = customTitle || CALLOUT_DEFAULT_TITLES[kind] || '참고';
  const remainingText = firstChild.value.slice(match[0].length);

  if (remainingText.length > 0) {
    firstChild.value = remainingText;
  } else {
    firstEl.children.shift();
    if (firstEl.children[0]?.type === 'element' && firstEl.children[0].tagName === 'br') {
      firstEl.children.shift();
    }
  }

  const bodyChildren = [...node.children];
  if (firstEl.children.length === 0) {
    bodyChildren.splice(firstElIdx, 1);
  }

  const isAnnotation = customTitle.startsWith('부연 설명');
  const classNames = ['md-callout', `md-callout-${kind}`];
  if (isAnnotation) {
    classNames.push('md-callout-annotation');
  }

  node.tagName = 'div';
  node.properties = {
    ...node.properties,
    className: classNames
  };

  const headerNode: Element = {
    type: 'element',
    tagName: 'div',
    properties: { className: ['md-callout-header'] },
    children: [
      {
        type: 'element',
        tagName: 'span',
        properties: { className: ['md-callout-title'] },
        children: [{ type: 'text', value: titleText }]
      }
    ]
  };

  const bodyNode: Element = {
    type: 'element',
    tagName: 'div',
    properties: { className: ['md-callout-body'] },
    children: bodyChildren
  };

  node.children = [headerNode, bodyNode];
}

export function buildAssetUrl(docFilePath: string, rawRef: string): string {
  return `md-asset://local?doc=${encodeURIComponent(docFilePath)}&ref=${encodeURIComponent(rawRef)}`;
}

export async function renderMarkdownToHtml(
  rawMarkdown: string,
  docFilePath: string
): Promise<RenderedMarkdownResult> {
  const body = stripFrontmatter(rawMarkdown);
  const headings: TocHeading[] = [];
  let headingCounter = 0;

  const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkHtmlBreaks)
    .use(remarkKoreanEmphasis)
    .use(remarkRehype)
    .use(rehypeKatex)
    .use(rehypeSanitize, SANITIZE_SCHEMA)
    .use(() => (tree: Root) => {
      const visitElement = (
        node: Element,
        index: number | undefined,
        parent: Parent | undefined,
        inSecondaryBlock: boolean
      ): void => {
        if (node.tagName === 'blockquote') {
          transformCalloutBlockquote(node);
        }

        const classes = Array.isArray(node.properties?.className)
          ? node.properties.className.map(String)
          : [];
        const isFootnoteSection =
          node.tagName === 'section' &&
          (classes.includes('footnotes') || 'dataFootnotes' in (node.properties ?? {}));
        const isCalloutBlock = classes.includes('md-callout');
        const nextSecondary = inSecondaryBlock || isFootnoteSection || isCalloutBlock;

        if (/^h[1-4]$/.test(node.tagName)) {
          if (classes.includes('sr-only')) {
            // remark-gfm 각주 섹션의 숨김 제목은 목차에서 제외하고 한국어 라벨로 표시
            node.properties = { ...node.properties, className: ['md-footnotes-title'] };
            node.children = [{ type: 'text', value: '각주 및 부연 설명' }];
          } else if (!inSecondaryBlock) {
            headingCounter += 1;
            const level = Number(node.tagName.slice(1));
            const text = extractText(node).trim();
            const id = `md-heading-${headingCounter}`;
            node.properties = { ...node.properties, id };
            if (text) {
              headings.push({ id, level, text });
            }
          }
        }

        if (node.tagName === 'img' && typeof node.properties?.src === 'string') {
          const src = node.properties.src.trim();
          if (!/^(https?:|data:|md-asset:)/i.test(src) && docFilePath) {
            node.properties.src = buildAssetUrl(docFilePath, src);
          }
        }

        if (node.tagName === 'table' && parent && index !== undefined) {
          const parentEl = parent as Element;
          const alreadyWrapped =
            parentEl.type === 'element' &&
            parentEl.tagName === 'div' &&
            Array.isArray(parentEl.properties?.className) &&
            parentEl.properties.className.includes('md-table-wrap');

          if (!alreadyWrapped) {
            const wrapper: Element = {
              type: 'element',
              tagName: 'div',
              properties: { className: ['md-table-wrap'] },
              children: [node]
            };
            parent.children[index] = wrapper;
          }
        }

        for (let i = 0; i < node.children.length; i += 1) {
          const child = node.children[i];
          if (child.type === 'element') {
            visitElement(child, i, node, nextSecondary);
          }
        }
      };

      for (let i = 0; i < tree.children.length; i += 1) {
        const child = tree.children[i];
        if (child.type === 'element') {
          visitElement(child, i, tree, false);
        }
      }
    })
    .use(rehypeStringify);

  const file = await processor.process(body);
  return {
    html: String(file),
    headings
  };
}

export async function highlightCodeBlock(
  code: string,
  lang: string,
  themeId: AppThemeId
): Promise<string> {
  const highlighter = await getHighlighterInstance();
  const normalizedLang = lang.toLowerCase().trim();
  const loadedLangs = highlighter.getLoadedLanguages();
  const resolvedLang = loadedLangs.includes(normalizedLang) ? normalizedLang : 'text';
  const preset = getThemePreset(themeId);
  return highlighter.codeToHtml(code, {
    lang: resolvedLang,
    theme: preset.shikiTheme
  });
}
