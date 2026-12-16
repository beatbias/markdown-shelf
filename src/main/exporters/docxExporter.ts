import fs from 'fs';
import path from 'path';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import { toString as mdastToString } from 'mdast-util-to-string';
import imageSize from 'image-size';
import type {
  Blockquote,
  Code,
  Content,
  Heading,
  Image,
  List,
  ListItem,
  Paragraph as MdParagraph,
  PhrasingContent,
  Root,
  Table as MdTable
} from 'mdast';
import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type FileChild,
  type ParagraphChild
} from 'docx';
import type { ExportOptions } from '@shared/types';
import { resolveSafeAssetPath } from '@shared/pathGuard';
import { parseMarkdownMetadata } from '../services/frontmatterParser';
import type { PrintableDocumentInput } from './printTemplate';

interface InlineStyle {
  bold?: boolean;
  italics?: boolean;
  strike?: boolean;
}

const MAX_IMAGE_WIDTH_PX = 560;
const MM_TO_TWIP = 56.6929;
const DEFAULT_BODY_FONT = process.platform === 'darwin' ? 'Apple SD Gothic Neo' : 'Malgun Gothic';
const DEFAULT_CODE_FONT = process.platform === 'darwin' ? 'Menlo' : 'Consolas';

function mmToTwip(mm: number): number {
  return Math.round(Math.max(0, mm) * MM_TO_TWIP);
}

function getHeadingLevel(depth: number): (typeof HeadingLevel)[keyof typeof HeadingLevel] {
  switch (depth) {
    case 1:
      return HeadingLevel.HEADING_1;
    case 2:
      return HeadingLevel.HEADING_2;
    case 3:
      return HeadingLevel.HEADING_3;
    case 4:
      return HeadingLevel.HEADING_4;
    case 5:
      return HeadingLevel.HEADING_5;
    default:
      return HeadingLevel.HEADING_6;
  }
}

function detectImageType(filePath: string): 'png' | 'jpg' | 'gif' | 'bmp' | null {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'png';
  if (ext === '.jpg' || ext === '.jpeg') return 'jpg';
  if (ext === '.gif') return 'gif';
  if (ext === '.bmp') return 'bmp';
  return null;
}

function createImageRunFromNode(
  node: Image,
  docFilePath: string,
  allowedRoots: readonly string[]
): ParagraphChild {
  const safePath = resolveSafeAssetPath(docFilePath, node.url, allowedRoots);
  if (!safePath || !fs.existsSync(safePath)) {
    return new TextRun({
      text: `[이미지: ${node.alt || node.url}]`,
      italics: true,
      color: '6B7280'
    });
  }

  const imageType = detectImageType(safePath);
  if (!imageType) {
    return new TextRun({
      text: `[지원하지 않는 이미지 형식: ${path.basename(safePath)}]`,
      italics: true,
      color: '6B7280'
    });
  }

  try {
    const buffer = fs.readFileSync(safePath);
    const dim = imageSize(buffer);
    let width = dim.width ?? 400;
    let height = dim.height ?? 300;
    if (width > MAX_IMAGE_WIDTH_PX) {
      const ratio = MAX_IMAGE_WIDTH_PX / width;
      width = MAX_IMAGE_WIDTH_PX;
      height = Math.max(1, Math.round(height * ratio));
    }
    return new ImageRun({
      type: imageType,
      data: buffer,
      transformation: { width, height }
    });
  } catch {
    return new TextRun({
      text: `[이미지 로드 실패: ${node.alt || path.basename(safePath)}]`,
      italics: true,
      color: 'DC2626'
    });
  }
}

function convertPhrasingNodes(
  nodes: readonly PhrasingContent[],
  docFilePath: string,
  allowedRoots: readonly string[],
  style: InlineStyle = {}
): ParagraphChild[] {
  const runs: ParagraphChild[] = [];

  for (const node of nodes) {
    switch (node.type) {
      case 'text':
        runs.push(
          new TextRun({
            text: node.value,
            bold: style.bold,
            italics: style.italics,
            strike: style.strike,
            font: DEFAULT_BODY_FONT
          })
        );
        break;
      case 'strong':
        runs.push(
          ...convertPhrasingNodes(node.children, docFilePath, allowedRoots, {
            ...style,
            bold: true
          })
        );
        break;
      case 'emphasis':
        runs.push(
          ...convertPhrasingNodes(node.children, docFilePath, allowedRoots, {
            ...style,
            italics: true
          })
        );
        break;
      case 'delete':
        runs.push(
          ...convertPhrasingNodes(node.children, docFilePath, allowedRoots, {
            ...style,
            strike: true
          })
        );
        break;
      case 'inlineCode':
        runs.push(
          new TextRun({
            text: node.value,
            font: DEFAULT_CODE_FONT,
            size: 19,
            shading: {
              type: ShadingType.CLEAR,
              color: 'auto',
              fill: 'F3F4F6'
            }
          })
        );
        break;
      case 'break':
        runs.push(new TextRun({ break: 1 }));
        break;
      case 'html':
        if (/^<br\s*\/?>$/i.test(node.value.trim())) {
          runs.push(new TextRun({ break: 1 }));
        }
        break;
      case 'link': {
        const linkText = mdastToString(node) || node.url;
        if (/^https?:\/\//i.test(node.url) || /^mailto:/i.test(node.url)) {
          runs.push(
            new ExternalHyperlink({
              link: node.url,
              children: [
                new TextRun({
                  text: linkText,
                  style: 'Hyperlink',
                  color: '2563EB',
                  underline: {},
                  font: DEFAULT_BODY_FONT
                })
              ]
            })
          );
        } else {
          runs.push(
            new TextRun({
              text: `${linkText} (${node.url})`,
              color: '2563EB',
              font: DEFAULT_BODY_FONT
            })
          );
        }
        break;
      }
      case 'image':
        runs.push(createImageRunFromNode(node, docFilePath, allowedRoots));
        break;
      default: {
        const fallback = mdastToString(node);
        if (fallback) {
          runs.push(new TextRun({ text: fallback, font: DEFAULT_BODY_FONT }));
        }
        break;
      }
    }
  }

  return runs;
}

function convertCodeBlock(node: Code): FileChild[] {
  const headerLabel = node.lang ? `[코드: ${node.lang}]` : '[코드]';
  const lines = node.value.split(/\r?\n/);
  const children: ParagraphChild[] = [];

  lines.forEach((line, idx) => {
    children.push(
      new TextRun({
        text: line || ' ',
        font: DEFAULT_CODE_FONT,
        size: 18,
        break: idx === 0 ? 0 : 1
      })
    );
  });

  return [
    new Paragraph({
      spacing: { before: 120, after: 40 },
      children: [
        new TextRun({
          text: headerLabel,
          bold: true,
          size: 17,
          color: '475569',
          font: DEFAULT_BODY_FONT
        })
      ]
    }),
    new Paragraph({
      spacing: { before: 0, after: 140 },
      indent: { left: 160, right: 160 },
      shading: {
        type: ShadingType.CLEAR,
        color: 'auto',
        fill: 'F8FAFC'
      },
      border: {
        top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
        bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
        left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
        right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' }
      },
      children
    })
  ];
}

function convertBlockquote(
  node: Blockquote,
  docFilePath: string,
  allowedRoots: readonly string[]
): FileChild[] {
  const results: FileChild[] = [];
  for (const child of node.children) {
    if (child.type === 'paragraph') {
      results.push(
        new Paragraph({
          indent: { left: 360 },
          spacing: { before: 60, after: 80 },
          shading: {
            type: ShadingType.CLEAR,
            color: 'auto',
            fill: 'F8FAFC'
          },
          border: {
            left: { style: BorderStyle.SINGLE, size: 18, color: '3B82F6' }
          },
          children: convertPhrasingNodes(child.children, docFilePath, allowedRoots, {
            italics: true
          })
        })
      );
    } else {
      results.push(...convertBlockNode(child, docFilePath, allowedRoots, 0));
    }
  }
  return results;
}

function convertList(
  listNode: List,
  docFilePath: string,
  allowedRoots: readonly string[],
  depth: number
): FileChild[] {
  const results: FileChild[] = [];
  const startIndex = listNode.start ?? 1;

  listNode.children.forEach((item: ListItem, idx: number) => {
    const bulletPrefix =
      typeof item.checked === 'boolean'
        ? item.checked
          ? '☑ '
          : '☐ '
        : listNode.ordered
          ? `${startIndex + idx}. `
          : '• ';

    let prefixApplied = false;
    for (const child of item.children) {
      if (child.type === 'paragraph') {
        const runs = convertPhrasingNodes(child.children, docFilePath, allowedRoots);
        if (!prefixApplied) {
          runs.unshift(new TextRun({ text: bulletPrefix, bold: true, font: DEFAULT_BODY_FONT }));
          prefixApplied = true;
        }
        results.push(
          new Paragraph({
            indent: { left: 320 * (depth + 1) },
            spacing: { before: 30, after: 40 },
            children: runs
          })
        );
      } else if (child.type === 'list') {
        results.push(...convertList(child, docFilePath, allowedRoots, depth + 1));
      } else {
        results.push(...convertBlockNode(child, docFilePath, allowedRoots, depth + 1));
      }
    }
  });

  return results;
}

function convertTable(
  tableNode: MdTable,
  docFilePath: string,
  allowedRoots: readonly string[]
): Table {
  const rows = tableNode.children.map((row, rowIndex) => {
    const isHeader = rowIndex === 0;
    const cells = row.children.map((cell) => {
      const runs = convertPhrasingNodes(cell.children, docFilePath, allowedRoots, {
        bold: isHeader
      });
      return new TableCell({
        shading: isHeader
          ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F1F5F9' }
          : undefined,
        margins: { top: 80, bottom: 80, left: 110, right: 110 },
        children: [
          new Paragraph({
            spacing: { before: 0, after: 0 },
            children: runs.length > 0 ? runs : [new TextRun({ text: '' })]
          })
        ]
      });
    });
    return new TableRow({
      tableHeader: isHeader,
      children: cells
    });
  });

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows
  });
}

function convertBlockNode(
  node: Content,
  docFilePath: string,
  allowedRoots: readonly string[],
  listDepth: number
): FileChild[] {
  switch (node.type) {
    case 'heading': {
      const heading = node as Heading;
      return [
        new Paragraph({
          heading: getHeadingLevel(heading.depth),
          spacing: { before: 220, after: 100 },
          children: convertPhrasingNodes(heading.children, docFilePath, allowedRoots, {
            bold: true
          })
        })
      ];
    }
    case 'paragraph': {
      const paragraph = node as MdParagraph;
      return [
        new Paragraph({
          spacing: { before: 60, after: 100 },
          children: convertPhrasingNodes(paragraph.children, docFilePath, allowedRoots)
        })
      ];
    }
    case 'code':
      return convertCodeBlock(node as Code);
    case 'blockquote':
      return convertBlockquote(node as Blockquote, docFilePath, allowedRoots);
    case 'list':
      return convertList(node as List, docFilePath, allowedRoots, listDepth);
    case 'table':
      return [
        convertTable(node as MdTable, docFilePath, allowedRoots),
        new Paragraph({ spacing: { before: 0, after: 100 }, children: [] })
      ];
    case 'thematicBreak':
      return [
        new Paragraph({
          spacing: { before: 120, after: 120 },
          border: {
            bottom: { style: BorderStyle.SINGLE, size: 6, color: 'CBD5E1' }
          },
          children: []
        })
      ];
    default: {
      const fallback = mdastToString(node);
      if (!fallback.trim()) {
        return [];
      }
      return [
        new Paragraph({
          spacing: { before: 40, after: 80 },
          children: [new TextRun({ text: fallback, font: DEFAULT_BODY_FONT })]
        })
      ];
    }
  }
}

function collectHeadingsForToc(root: Root): Array<{ depth: number; text: string }> {
  const result: Array<{ depth: number; text: string }> = [];
  for (const child of root.children) {
    if (child.type === 'heading' && child.depth <= 3) {
      const text = mdastToString(child).trim();
      if (text) {
        result.push({ depth: child.depth, text });
      }
    }
  }
  return result;
}

export async function generateDocxBuffer(
  docs: readonly PrintableDocumentInput[],
  options: ExportOptions,
  allowedRoots: readonly string[]
): Promise<Buffer> {
  const parser = unified().use(remarkParse).use(remarkGfm);
  const parsedDocs = docs.map((doc) => {
    const meta = parseMarkdownMetadata(doc.rawContent, doc.filePath);
    const ast = parser.parse(meta.bodyContent) as Root;
    return {
      filePath: doc.filePath,
      title: meta.title,
      ast
    };
  });

  const documentTitle =
    docs.length > 1
      ? options.mergedTitle?.trim() || '병합 문서'
      : parsedDocs[0]?.title || '문서';

  const sectionChildren: FileChild[] = [];

  if (options.includeToc) {
    const tocEntries: Array<{ depth: number; text: string }> = [];
    for (const item of parsedDocs) {
      if (parsedDocs.length > 1) {
        tocEntries.push({ depth: 1, text: item.title });
      }
      for (const h of collectHeadingsForToc(item.ast)) {
        tocEntries.push({
          depth: parsedDocs.length > 1 ? Math.min(h.depth + 1, 3) : h.depth,
          text: h.text
        });
      }
    }

    if (tocEntries.length > 0) {
      sectionChildren.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 120, after: 140 },
          children: [new TextRun({ text: '목차', bold: true, font: DEFAULT_BODY_FONT })]
        })
      );
      for (const entry of tocEntries) {
        sectionChildren.push(
          new Paragraph({
            indent: { left: (entry.depth - 1) * 260 },
            spacing: { before: 20, after: 40 },
            children: [
              new TextRun({
                text: `${entry.depth === 1 ? '• ' : '- '}${entry.text}`,
                font: DEFAULT_BODY_FONT,
                size: entry.depth === 1 ? 21 : 19
              })
            ]
          })
        );
      }
      sectionChildren.push(new Paragraph({ children: [new PageBreak()] }));
    }
  }

  parsedDocs.forEach((doc, idx) => {
    if (idx > 0) {
      sectionChildren.push(new Paragraph({ children: [new PageBreak()] }));
    }
    if (parsedDocs.length > 1) {
      sectionChildren.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 100, after: 160 },
          border: {
            bottom: { style: BorderStyle.SINGLE, size: 12, color: '2563EB' }
          },
          children: [
            new TextRun({
              text: doc.title,
              bold: true,
              color: '1E3A8A',
              font: DEFAULT_BODY_FONT
            })
          ]
        })
      );
    }

    for (const node of doc.ast.children) {
      sectionChildren.push(...convertBlockNode(node, doc.filePath, allowedRoots, 0));
    }
  });

  const pageWidthTwip = options.pageSize === 'Letter' ? 12240 : 11906;
  const pageHeightTwip = options.pageSize === 'Letter' ? 15840 : 16838;
  const marginTwip = mmToTwip(options.marginMm);

  const wordDoc = new Document({
    title: documentTitle,
    creator: 'Markdown Shelf',
    sections: [
      {
        properties: {
          page: {
            size: {
              width: pageWidthTwip,
              height: pageHeightTwip,
              orientation:
                options.orientation === 'landscape'
                  ? PageOrientation.LANDSCAPE
                  : PageOrientation.PORTRAIT
            },
            margin: {
              top: marginTwip,
              bottom: marginTwip,
              left: marginTwip,
              right: marginTwip
            }
          }
        },
        headers: options.includeHeaderFooter
          ? {
              default: new Header({
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [
                      new TextRun({
                        text: documentTitle,
                        size: 16,
                        color: '6B7280',
                        font: DEFAULT_BODY_FONT
                      })
                    ]
                  })
                ]
              })
            }
          : undefined,
        footers: options.includeHeaderFooter
          ? {
              default: new Footer({
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [
                      new TextRun({
                        children: [PageNumber.CURRENT, ' / ', PageNumber.TOTAL_PAGES],
                        size: 16,
                        color: '6B7280',
                        font: DEFAULT_BODY_FONT
                      })
                    ]
                  })
                ]
              })
            }
          : undefined,
        children: sectionChildren
      }
    ]
  });

  return Packer.toBuffer(wordDoc);
}

export async function exportDocumentsToDocx(
  docs: readonly PrintableDocumentInput[],
  outputDocxPath: string,
  options: ExportOptions,
  allowedRoots: readonly string[],
  signal?: AbortSignal
): Promise<void> {
  if (signal?.aborted) {
    throw new Error('내보내기가 취소되었습니다.');
  }

  const buffer = await generateDocxBuffer(docs, options, allowedRoots);
  if (signal?.aborted) {
    throw new Error('내보내기가 취소되었습니다.');
  }

  const outDir = path.dirname(outputDocxPath);
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }
  fs.writeFileSync(outputDocxPath, buffer);
}
