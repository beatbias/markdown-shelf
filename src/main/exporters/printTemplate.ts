import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkRehype from 'remark-rehype';
import rehypeKatex from 'rehype-katex';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import rehypeStringify from 'rehype-stringify';
import { visit } from 'unist-util-visit';
import type { Element, Root, Text } from 'hast';
import type { ExportOptions, TocHeading } from '@shared/types';
import { resolveSafeAssetPath } from '@shared/pathGuard';
import { remarkHtmlBreaks } from '@shared/remarkHtmlBreaks';
import { parseMarkdownMetadata } from '../services/frontmatterParser';

export interface PrintableDocumentInput {
  filePath: string;
  rawContent: string;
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
    '*': [...(defaultSchema.attributes?.['*'] ?? []), 'className', 'style', 'aria-hidden'],
    code: [['className', /^language-./]],
    input: ['type', 'checked', 'disabled']
  }
};

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.gif':
      return 'image/gif';
    case '.webp':
      return 'image/webp';
    case '.svg':
      return 'image/svg+xml';
    case '.bmp':
      return 'image/bmp';
    default:
      return 'application/octet-stream';
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function extractNodeText(node: Element | Text): string {
  if (node.type === 'text') {
    return node.value;
  }
  return node.children
    .map((child) => {
      if (child.type === 'text' || child.type === 'element') {
        return extractNodeText(child);
      }
      return '';
    })
    .join('');
}

function resolvePackageAsset(relativePathFromNodeModules: string): string | null {
  const candidates: string[] = [];
  if (typeof process.resourcesPath === 'string' && process.resourcesPath) {
    candidates.push(
      path.join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', relativePathFromNodeModules)
    );
  }
  candidates.push(path.resolve(process.cwd(), 'node_modules', relativePathFromNodeModules));
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function readKatexCssWithAbsoluteFonts(): string {
  const cssPath = resolvePackageAsset(path.join('katex', 'dist', 'katex.min.css'));
  if (!cssPath) {
    return '';
  }
  const cssDir = path.dirname(cssPath);
  const rawCss = fs.readFileSync(cssPath, 'utf8');
  return rawCss.replace(/url\((['"]?)(fonts\/[^)'"]+)\1\)/g, (_match, _quote, relFont: string) => {
    const fontFileUrl = pathToFileURL(path.join(cssDir, relFont)).href;
    return `url("${fontFileUrl}")`;
  });
}

async function renderSingleMarkdownToHtml(
  doc: PrintableDocumentInput,
  allowedRoots: readonly string[],
  headingPrefix: string
): Promise<{ title: string; html: string; headings: TocHeading[] }> {
  const parsed = parseMarkdownMetadata(doc.rawContent, doc.filePath);
  const headings: TocHeading[] = [];
  let headingCounter = 0;

  const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkHtmlBreaks)
    .use(remarkRehype)
    .use(rehypeKatex)
    .use(rehypeSanitize, SANITIZE_SCHEMA)
    .use(() => (tree: Root) => {
      visit(tree, 'element', (node: Element) => {
        if (/^h[1-4]$/.test(node.tagName)) {
          headingCounter += 1;
          const level = Number(node.tagName.slice(1));
          const text = extractNodeText(node).trim();
          const id = `${headingPrefix}h-${headingCounter}`;
          node.properties = { ...node.properties, id };
          if (text) {
            headings.push({ id, level, text });
          }
        }

        if (node.tagName === 'img' && typeof node.properties?.src === 'string') {
          const safePath = resolveSafeAssetPath(doc.filePath, node.properties.src, allowedRoots);
          if (safePath && fs.existsSync(safePath)) {
            const buf = fs.readFileSync(safePath);
            const mime = getMimeType(safePath);
            node.properties.src = `data:${mime};base64,${buf.toString('base64')}`;
          }
        }
      });
    })
    .use(rehypeStringify);

  const file = await processor.process(parsed.bodyContent);
  return {
    title: parsed.title,
    html: String(file),
    headings
  };
}

export async function buildPrintableHtml(
  docs: readonly PrintableDocumentInput[],
  options: ExportOptions,
  allowedRoots: readonly string[]
): Promise<{ html: string; documentTitle: string }> {
  const renderedDocs: Array<{ title: string; html: string; headings: TocHeading[] }> = [];
  const allHeadings: TocHeading[] = [];

  for (let i = 0; i < docs.length; i += 1) {
    const rendered = await renderSingleMarkdownToHtml(docs[i], allowedRoots, `doc${i}-`);
    renderedDocs.push(rendered);
    if (docs.length > 1) {
      allHeadings.push({ id: `doc-section-${i}`, level: 1, text: rendered.title });
      for (const h of rendered.headings) {
        allHeadings.push({ id: h.id, level: Math.min(h.level + 1, 4), text: h.text });
      }
    } else {
      allHeadings.push(...rendered.headings);
    }
  }

  const documentTitle =
    docs.length > 1
      ? options.mergedTitle?.trim() || '병합 문서'
      : renderedDocs[0]?.title || '문서';

  const tocHtml =
    options.includeToc && allHeadings.length > 0
      ? `<nav class="print-toc">
          <h2>목차</h2>
          <ul>
            ${allHeadings
              .map(
                (h) =>
                  `<li class="toc-level-${h.level}"><a href="#${escapeHtml(h.id)}">${escapeHtml(h.text)}</a></li>`
              )
              .join('\n')}
          </ul>
        </nav>
        <div class="page-break"></div>`
      : '';

  const bodySections = renderedDocs
    .map((doc, idx) => {
      const divider = idx > 0 ? '<div class="page-break"></div>' : '';
      const header =
        docs.length > 1
          ? `<div id="doc-section-${idx}" class="merged-doc-banner">${escapeHtml(doc.title)}</div>`
          : '';
      return `${divider}<section class="markdown-body">${header}${doc.html}</section>`;
    })
    .join('\n');

  const katexCss = readKatexCssWithAbsoluteFonts();
  const mermaidScriptPath = resolvePackageAsset(path.join('mermaid', 'dist', 'mermaid.min.js'));
  const mermaidScriptTag = mermaidScriptPath
    ? `<script src="${pathToFileURL(mermaidScriptPath).href}"></script>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(documentTitle)}</title>
  <style>${katexCss}</style>
  <style>
    @page {
      size: ${options.pageSize} ${options.orientation};
      margin: ${options.marginMm}mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: "Malgun Gothic", "Apple SD Gothic Neo", "Segoe UI", sans-serif;
      font-size: 10.5pt;
      line-height: 1.65;
      color: #111827;
      background: #ffffff;
    }
    .print-toc {
      margin-bottom: 20px;
      padding: 16px 20px;
      border: 1px solid #e5e7eb;
      border-radius: 6px;
      background: #f9fafb;
    }
    .print-toc h2 { margin: 0 0 12px 0; font-size: 14pt; border-bottom: 1px solid #d1d5db; padding-bottom: 6px; }
    .print-toc ul { list-style: none; margin: 0; padding: 0; }
    .print-toc li { margin: 4px 0; }
    .print-toc a { color: #1f2937; text-decoration: none; }
    .print-toc .toc-level-2 { padding-left: 14px; }
    .print-toc .toc-level-3 { padding-left: 28px; font-size: 9.5pt; }
    .print-toc .toc-level-4 { padding-left: 42px; font-size: 9pt; color: #4b5563; }
    .merged-doc-banner {
      font-size: 18pt;
      font-weight: 700;
      color: #1e3a8a;
      border-bottom: 2px solid #2563eb;
      padding-bottom: 6px;
      margin-bottom: 16px;
    }
    .page-break { page-break-before: always; break-before: page; }
    .markdown-body h1 { font-size: 20pt; margin: 18px 0 10px; border-bottom: 1px solid #e5e7eb; padding-bottom: 4px; page-break-after: avoid; }
    .markdown-body h2 { font-size: 15pt; margin: 16px 0 8px; border-bottom: 1px solid #f3f4f6; padding-bottom: 3px; page-break-after: avoid; }
    .markdown-body h3 { font-size: 12.5pt; margin: 14px 0 6px; page-break-after: avoid; }
    .markdown-body h4 { font-size: 11pt; margin: 12px 0 6px; page-break-after: avoid; }
    .markdown-body p { margin: 8px 0; }
    .markdown-body ul, .markdown-body ol { margin: 8px 0; padding-left: 22px; }
    .markdown-body li { margin: 3px 0; }
    .markdown-body blockquote {
      margin: 10px 0;
      padding: 6px 14px;
      border-left: 4px solid #3b82f6;
      background: #f8fafc;
      color: #334155;
    }
    .markdown-body code {
      font-family: "SF Mono", Menlo, Monaco, Consolas, "Cascadia Code", monospace;
      font-size: 9pt;
      background: #f3f4f6;
      padding: 1px 4px;
      border-radius: 3px;
    }
    .markdown-body pre {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 10px 12px;
      overflow-x: hidden;
      white-space: pre-wrap;
      word-break: break-word;
      page-break-inside: avoid;
    }
    .markdown-body pre code { background: transparent; padding: 0; font-size: 8.5pt; }
    .markdown-body table {
      width: 100%;
      border-collapse: collapse;
      margin: 12px 0;
      font-size: 9.5pt;
      page-break-inside: auto;
    }
    .markdown-body tr { page-break-inside: avoid; }
    .markdown-body th, .markdown-body td {
      border: 1px solid #cbd5e1;
      padding: 6px 8px;
      text-align: left;
      vertical-align: top;
      word-break: keep-all;
      overflow-wrap: break-word;
    }
    .markdown-body th { background: #f1f5f9; font-weight: 600; white-space: nowrap; }
    .markdown-body img { max-width: 100%; height: auto; display: block; margin: 10px auto; page-break-inside: avoid; }
    .markdown-body hr { border: none; border-top: 1px solid #d1d5db; margin: 16px 0; }
    .mermaid-diagram { text-align: center; margin: 12px 0; page-break-inside: avoid; }
    .mermaid-diagram svg { max-width: 100%; height: auto; }
  </style>
  ${mermaidScriptTag}
</head>
<body>
  ${tocHtml}
  ${bodySections}
  <script>
    window.__MD_EXPORT_READY__ = false;
    (async function () {
      try {
        const blocks = Array.from(document.querySelectorAll('pre > code.language-mermaid'));
        if (blocks.length > 0 && window.mermaid) {
          window.mermaid.initialize({
            startOnLoad: false,
            theme: 'default',
            securityLevel: 'strict',
            suppressErrorRendering: true
          });
          for (let i = 0; i < blocks.length; i += 1) {
            const codeEl = blocks[i];
            const preEl = codeEl.parentElement;
            const source = codeEl.textContent || '';
            const renderId = 'mermaid-pdf-' + i;
            try {
              await window.mermaid.parse(source);
              const rendered = await window.mermaid.render(renderId, source);
              const wrapper = document.createElement('div');
              wrapper.className = 'mermaid-diagram';
              wrapper.innerHTML = rendered.svg;
              if (preEl) {
                preEl.replaceWith(wrapper);
              }
            } catch {
              const stray1 = document.getElementById(renderId);
              if (stray1) stray1.remove();
              const stray2 = document.getElementById('d' + renderId);
              if (stray2) stray2.remove();
            }
          }
        }
        if (document.fonts && document.fonts.ready) {
          await document.fonts.ready;
        }
      } finally {
        window.__MD_EXPORT_READY__ = true;
      }
    })();
  </script>
</body>
</html>`;

  return { html, documentTitle };
}
