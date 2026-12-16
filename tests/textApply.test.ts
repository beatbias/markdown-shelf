import { describe, expect, it } from 'vitest';
import {
  applyFootnoteAnnotationToMarkdown,
  applyInsertionToMarkdown,
  applyReplacementToMarkdown
} from '../src/renderer/lib/textApply';

describe('textApply', () => {
  const sample = [
    '# 아키텍처 개요',
    '',
    '이 문서는 **핵심 모듈**의 데이터 흐름을 설명합니다.',
    '',
    '다음 섹션 내용입니다.'
  ].join('\n');

  it('선택 영역을 정확 또는 마크다운 기호 유연 매칭으로 대체한다', () => {
    const exact = applyReplacementToMarkdown(sample, '다음 섹션 내용입니다.', '개선된 결론입니다.');
    expect(exact.matched).toBe(true);
    expect(exact.nextContent).toContain('개선된 결론입니다.');
    expect(exact.nextContent).not.toContain('다음 섹션 내용입니다.');

    const fuzzy = applyReplacementToMarkdown(
      sample,
      '이 문서는 핵심 모듈의 데이터 흐름을 설명합니다.',
      '새 개요 문장입니다.'
    );
    expect(fuzzy.matched).toBe(true);
    expect(fuzzy.nextContent).toContain('새 개요 문장입니다.');
    expect(fuzzy.nextContent).not.toContain('**핵심 모듈**');

    const wrapped = applyReplacementToMarkdown(sample, '핵심 모듈', '코어 엔진');
    expect(wrapped.matched).toBe(true);
    expect(wrapped.nextContent).toContain('이 문서는 코어 엔진의 데이터 흐름을 설명합니다.');
  });

  it('원문에 없는 선택 텍스트는 안전하게 matched=false를 반환한다', () => {
    const res = applyReplacementToMarkdown(sample, '존재하지 않는 문장', '대체');
    expect(res.matched).toBe(false);
    expect(res.nextContent).toBe(sample);
  });

  it('선택 영역 아래 삽입 및 미일치 시 문서 말단 추가를 처리한다', () => {
    const below = applyInsertionToMarkdown(sample, '다음 섹션 내용입니다.', '> AI 보충 설명');
    expect(below.insertedAtSelection).toBe(true);
    expect(below.nextContent).toContain('다음 섹션 내용입니다.\n\n> AI 보충 설명');

    const fallback = applyInsertionToMarkdown(sample, '없는 문장', '하단 추가 내용');
    expect(fallback.insertedAtSelection).toBe(false);
    expect(fallback.nextContent.endsWith('하단 추가 내용\n')).toBe(true);
  });

  it('선택 문구가 속한 문단의 마지막 줄 바로 아래에 부연 설명 콜아웃을 첨부한다', () => {
    const multiParagraph = [
      '# 아키텍처 개요',
      '',
      '첫 번째 문단은 **핵심 모듈**의 데이터 흐름을 설명합니다.',
      '같은 문단의 두 번째 줄입니다.',
      '',
      '두 번째 문단 내용입니다.'
    ].join('\n');

    const res = applyFootnoteAnnotationToMarkdown(
      multiParagraph,
      '핵심 모듈',
      '> **보충 설명** 데이터 수집과 변환을 담당하는 계층입니다.\n- 스키마 검증 수행'
    );
    expect(res.insertedAtSelection).toBe(true);

    const idxParagraphEnd = res.nextContent.indexOf('같은 문단의 두 번째 줄입니다.');
    const idxCallout = res.nextContent.indexOf('> [!NOTE] 부연 설명 · 핵심 모듈');
    const idxSecondPara = res.nextContent.indexOf('두 번째 문단 내용입니다.');

    expect(idxParagraphEnd).toBeGreaterThan(-1);
    expect(idxCallout).toBeGreaterThan(idxParagraphEnd);
    expect(idxSecondPara).toBeGreaterThan(idxCallout);
    // 응답에 포함된 최외곽 > 인용 기호가 벗겨져 중첩 blockquote(> >)가 생성되지 않아야 한다
    expect(res.nextContent).not.toContain('> >');
    expect(res.nextContent).toContain(
      '> **보충 설명** 데이터 수집과 변환을 담당하는 계층입니다.\n> - 스키마 검증 수행'
    );

    // 표 내부 문구 선택 시 표를 쪼개지 않고 표 바로 아래에 배치
    const withTable = [
      '| 항목 | 설명 |',
      '| --- | --- |',
      '| Bitemporal | 이중 시간축 |',
      '| Audit | 감사 이력 |',
      '',
      '표 다음 문단입니다.'
    ].join('\n');
    const tableRes = applyFootnoteAnnotationToMarkdown(withTable, 'Bitemporal', '이중 시간축 설명');
    expect(tableRes.insertedAtSelection).toBe(true);
    expect(tableRes.nextContent.indexOf('> [!NOTE] 부연 설명 · Bitemporal')).toBeGreaterThan(
      tableRes.nextContent.indexOf('| Audit | 감사 이력 |')
    );
    expect(tableRes.nextContent.indexOf('표 다음 문단입니다.')).toBeGreaterThan(
      tableRes.nextContent.indexOf('> [!NOTE] 부연 설명 · Bitemporal')
    );
  });
});
