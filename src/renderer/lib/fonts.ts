export type FontPresetId =
  | 'pretendard'
  | 'malgun'
  | 'noto-sans'
  | 'nanum-gothic'
  | 'serif'
  | 'mono'
  | 'custom';

export interface FontPresetDefinition {
  id: Exclude<FontPresetId, 'custom'>;
  label: string;
  description: string;
  cssFamily: string;
}

export const DEFAULT_FONT_PRESET: FontPresetId = 'pretendard';
export const DEFAULT_DOC_FONT_SIZE = 15;
export const DOC_FONT_SIZE_MIN = 13;
export const DOC_FONT_SIZE_MAX = 20;

export const FONT_PRESETS: readonly FontPresetDefinition[] = [
  {
    id: 'pretendard',
    label: 'Pretendard (기본)',
    description: '앱 내장 정적 Pretendard 폰트',
    cssFamily: "'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', 'Segoe UI', system-ui, sans-serif"
  },
  {
    id: 'malgun',
    label: '시스템 고딕',
    description: 'OS 기본 시스템 고딕 (맑은 고딕 / Apple SD Gothic Neo)',
    cssFamily: "'Apple SD Gothic Neo', 'Malgun Gothic', '맑은 고딕', 'Segoe UI', system-ui, sans-serif"
  },
  {
    id: 'noto-sans',
    label: 'Noto Sans KR',
    description: 'Noto Sans KR (미설치 시 Pretendard로 대체)',
    cssFamily: "'Noto Sans KR', 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif"
  },
  {
    id: 'nanum-gothic',
    label: '나눔고딕',
    description: 'NanumGothic (미설치 시 Pretendard로 대체)',
    cssFamily: "'NanumGothic', '나눔고딕', 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif"
  },
  {
    id: 'serif',
    label: '명조 / 세리프',
    description: '긴 문장 읽기에 적합한 바탕/명조 계열',
    cssFamily: "'Noto Serif KR', 'RIDIBatang', 'AppleMyungjo', 'Batang', '바탕', Georgia, serif"
  },
  {
    id: 'mono',
    label: '고정폭 (코드)',
    description: 'SF Mono / Cascadia Code / D2Coding / Menlo / Consolas',
    cssFamily: "'SF Mono', Menlo, Monaco, 'Cascadia Code', 'D2Coding', Consolas, 'Pretendard', monospace"
  }
];

export function isFontPresetId(value: string): value is FontPresetId {
  return value === 'custom' || FONT_PRESETS.some((p) => p.id === value);
}

function sanitizeCustomFontName(raw: string): string {
  // CSS 인젝션 방지를 위해 세미콜론·중괄호·줄바꿈 제거
  const cleaned = raw.replace(/[;{}<>\\/\r\n"]/g, '').trim();
  if (!cleaned) return '';
  return cleaned
    .split(',')
    .map((part) => part.trim().replace(/^'+|'+$/g, ''))
    .filter(Boolean)
    .map((name) => (/\s/.test(name) ? `'${name}'` : name))
    .join(', ');
}

export function resolveFontFamily(presetId: FontPresetId, customFont: string): string {
  if (presetId === 'custom') {
    const safe = sanitizeCustomFontName(customFont);
    if (safe) {
      return `${safe}, 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`;
    }
    return FONT_PRESETS[0].cssFamily;
  }
  const found = FONT_PRESETS.find((p) => p.id === presetId);
  return found ? found.cssFamily : FONT_PRESETS[0].cssFamily;
}

export function clampDocFontSize(size: number): number {
  if (!Number.isFinite(size)) return DEFAULT_DOC_FONT_SIZE;
  return Math.min(DOC_FONT_SIZE_MAX, Math.max(DOC_FONT_SIZE_MIN, Math.round(size)));
}
