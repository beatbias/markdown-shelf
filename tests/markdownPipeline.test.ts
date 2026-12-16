import { describe, expect, it } from 'vitest';
import { renderMarkdownToHtml } from '../src/renderer/lib/markdownPipeline';

describe('markdownPipeline table rendering', () => {
  it('표 셀 내부의 <br> 및 <br/> 태그를 유지하고 테이블을 .md-table-wrap으로 감싼다', async () => {
    const md = [
      '| 노드 타입 | 속성 타입 | 필수 |',
      '| --- | --- | --- |',
      '| `Database` | STRING<br>STRING<br/>LIST[STR] | O<br />X<br>X |'
    ].join('\n');

    const result = await renderMarkdownToHtml(md, 'C:/docs/schema.md');
    expect(result.html).toContain('<div class="md-table-wrap"><table>');
    expect(result.html).toContain('</table></div>');
    expect(result.html).toMatch(/STRING<br>\s*STRING<br>\s*LIST\[STR\]/);
    expect(result.html).toMatch(/O<br>\s*X<br>\s*X/);
  });

  it('위험한 HTML 스크립트 태그는 여전히 살균 처리한다', async () => {
    const md = '| 컬럼 |\n| --- |\n| 안전<br><script>alert(1)</script> |';
    const result = await renderMarkdownToHtml(md, 'C:/docs/xss.md');
    expect(result.html).toContain('안전<br>');
    expect(result.html).not.toContain('<script>');
  });

  it('GFM 각주와 문단 부연 설명 콜아웃, 한글+괄호/따옴표 강조를 정상 렌더링하고 내부 제목은 목차에서 제외한다', async () => {
    const md = [
      '# 개요',
      '',
      '이 문서는 **유효 시간(Valid Time)**과 *"과거의 데이터를 소급 수정했을 때?"*를 설명합니다.',
      '인라인 코드 `**유지됨**`은 변환하지 않습니다.',
      '',
      '> [!NOTE] 부연 설명 · Bitemporal',
      '> 데이터의 이력을 **트랜잭션 시간(Transaction Time)**이라는 축으로 관리합니다.',
      '> ### 도입 배경',
      '> - 감사 및 재현성',
      '',
      '참조 문구[^1]입니다.',
      '',
      '[^1]: **Bitemporal** — 중앙 처리 계층입니다.',
      '    ### 각주 내부 소제목'
    ].join('\n');

    const result = await renderMarkdownToHtml(md, 'C:/docs/footnote.md');
    expect(result.html).toContain('<strong>유효 시간(Valid Time)</strong>과');
    expect(result.html).toContain('<em>"과거의 데이터를 소급 수정했을 때?"</em>를');
    expect(result.html).toContain('<code>**유지됨**</code>');
    expect(result.html).toContain('md-callout-annotation');
    expect(result.html).toContain('부연 설명 · Bitemporal');
    expect(result.html).toContain('<strong>트랜잭션 시간(Transaction Time)</strong>이라는');
    expect(result.html).toContain('data-footnote-ref');
    expect(result.html).toContain('data-footnotes');
    expect(result.html).toContain('각주 및 부연 설명');
    expect(result.headings.map((h) => h.text)).toEqual(['개요']);
  });
});
