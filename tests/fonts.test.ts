import { describe, expect, it } from 'vitest';
import {
  clampDocFontSize,
  DEFAULT_FONT_PRESET,
  resolveFontFamily
} from '../src/renderer/lib/fonts';

describe('fonts', () => {
  it('기본 폰트 프리셋은 pretendard이며 정적 Pretendard를 우선 적용한다', () => {
    expect(DEFAULT_FONT_PRESET).toBe('pretendard');
    expect(resolveFontFamily('pretendard', '')).toContain("'Pretendard'");
  });

  it('사용자 지정 폰트 문자열에서 CSS 위험 문자를 제거하고 안전한 폴백을 결합한다', () => {
    expect(resolveFontFamily('custom', 'Wanted Sans; color: red')).toContain("'Wanted Sans color: red'");
    expect(resolveFontFamily('custom', 'D2Coding, Spoqa Han Sans Neo')).toContain(
      "D2Coding, 'Spoqa Han Sans Neo', 'Pretendard'"
    );
    expect(resolveFontFamily('custom', '   ')).toContain("'Pretendard'");
  });

  it('문서 본문 글자 크기를 허용 범위(13~20px)로 클램핑한다', () => {
    expect(clampDocFontSize(10)).toBe(13);
    expect(clampDocFontSize(15)).toBe(15);
    expect(clampDocFontSize(28)).toBe(20);
  });
});
