import { visit } from 'unist-util-visit';
import type { Html, Parent, Root } from 'mdast';

const BR_TAG_PATTERN = /^<br\s*\/?>$/i;

/**
 * Markdown 표 셀 및 문단 내부의 <br>, <br/> HTML 노드를 MDAST break 노드로 변환한다.
 * remark-rehype의 기본 안전 모드(allowDangerousHtml: false)에서도 줄바꿈이 유실되지 않는다.
 */
export function remarkHtmlBreaks(): (tree: Root) => void {
  return (tree: Root) => {
    visit(tree, 'html', (node: Html, index: number | undefined, parent: Parent | undefined) => {
      if (index === undefined || !parent) {
        return;
      }
      if (BR_TAG_PATTERN.test(node.value.trim())) {
        parent.children[index] = { type: 'break' };
      }
    });
  };
}
