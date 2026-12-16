import { describe, expect, it } from 'vitest';
import { parseMarkdownMetadata } from '../src/main/services/frontmatterParser';

describe('frontmatterParser', () => {
  it('YAML Frontmatter에서 title, tags, category를 읽기 전용으로 추출한다', () => {
    const raw = [
      '---',
      'title: 아키텍처 설계서',
      'category: 설계',
      'tags:',
      '  - electron',
      '  - markdown',
      '---',
      '',
      '# 본문 제목',
      '본문 **강조** 텍스트와 [링크](https://example.com)'
    ].join('\n');

    const meta = parseMarkdownMetadata(raw, 'C:/docs/arch.md');
    expect(meta.title).toBe('아키텍처 설계서');
    expect(meta.frontmatterCategory).toBe('설계');
    expect(meta.frontmatterTags).toEqual(['electron', 'markdown']);
    expect(meta.bodyContent).toContain('# 본문 제목');
    expect(meta.plainText).toContain('강조');
    expect(meta.plainText).not.toContain('https://example.com');
  });

  it('Frontmatter가 없으면 첫 H1을 제목으로 사용하고, 깨진 YAML에도 예외 없이 동작한다', () => {
    const noFm = '# 운영 매뉴얼\n\n절차 설명';
    expect(parseMarkdownMetadata(noFm, 'C:/docs/ops.md').title).toBe('운영 매뉴얼');

    const brokenYaml = '---\ntitle: [broken\n---\n# 복구 제목\n내용';
    const parsed = parseMarkdownMetadata(brokenYaml, 'C:/docs/broken.md');
    expect(parsed.title).toBe('복구 제목');
  });
});
