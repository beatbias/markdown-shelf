import type { PhrasingContent, Root, Text } from 'mdast';
import { visit } from 'unist-util-visit';

/**
 * CommonMark 파서가 괄호/따옴표 + 한국어 조사 조합(예: **유효 시간(Valid Time)**과, *"질문?"*를)에서
 * 닫는 구분자를 인식하지 못해 평문 text 노드로 남긴 강조 마크업을 보정한다.
 * 코드 블록(code), 인라인 코드(inlineCode), 링크 URL 등에는 방문하지 않고 text 노드만 처리한다.
 */
const KOREAN_EMPHASIS_PATTERN =
  /(\*\*[^\s*](?:[^*\n]*?[^\s*])?\*\*|(?<!\*)\*[^\s*](?:[^*\n]*?[^\s*])?\*(?!\*))/g;

function parseTextWithKoreanEmphasis(value: string): PhrasingContent[] | null {
  if (!value.includes('*')) {
    return null;
  }

  KOREAN_EMPHASIS_PATTERN.lastIndex = 0;
  const nodes: PhrasingContent[] = [];
  let lastIndex = 0;
  let matched = false;
  let match = KOREAN_EMPHASIS_PATTERN.exec(value);

  while (match !== null) {
    const token = match[0];
    const start = match.index;

    if (start > lastIndex) {
      nodes.push({ type: 'text', value: value.slice(lastIndex, start) });
    }

    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      const inner = token.slice(2, -2);
      const innerNodes = parseTextWithKoreanEmphasis(inner) ?? [{ type: 'text', value: inner }];
      nodes.push({ type: 'strong', children: innerNodes });
      matched = true;
    } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      const inner = token.slice(1, -1);
      nodes.push({ type: 'emphasis', children: [{ type: 'text', value: inner }] });
      matched = true;
    } else {
      nodes.push({ type: 'text', value: token });
    }

    lastIndex = start + token.length;
    match = KOREAN_EMPHASIS_PATTERN.exec(value);
  }

  if (!matched) {
    return null;
  }

  if (lastIndex < value.length) {
    nodes.push({ type: 'text', value: value.slice(lastIndex) });
  }

  return nodes;
}

export function remarkKoreanEmphasis() {
  return (tree: Root): void => {
    visit(tree, 'text', (node: Text, index, parent) => {
      if (!parent || index === undefined || !('children' in parent)) {
        return;
      }
      const replaced = parseTextWithKoreanEmphasis(node.value);
      if (!replaced) {
        return;
      }
      (parent.children as PhrasingContent[]).splice(index, 1, ...replaced);
      return index + replaced.length;
    });
  };
}
