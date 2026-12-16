---
name: extend-markdown-and-export
description: >-
  Markdown 문법 플러그인, 뷰어 HTML 렌더링 파이프라인, 코드 구문 강조(Shiki), 수식(KaTeX), 다이어그램(Mermaid), 테마·폰트 프리셋, 또는 PDF/DOCX 문서 내보내기 변환기를 수정·확장할 때 사용한다.
---

# Markdown 렌더링·테마 및 PDF/DOCX 내보내기 확장 절차

`markdown-shelf`는 용도에 따라 4개의 Markdown 처리 경로를 가지고 있으므로, 문법이나 스타일을 변경할 때 누락되는 경로가 없도록 대조하여 반영한다.

| 처리 경로 | 대상 파일 | 출력 형태 및 역할 |
| --- | --- | --- |
| 화면 뷰어 | `src/renderer/lib/markdownPipeline.ts` + `src/renderer/components/MarkdownViewer.tsx` | HAST 변환·살균 HTML + 클라이언트 Shiki/Mermaid DOM 후처리 |
| PDF 내보내기 | `src/main/exporters/printTemplate.ts` + `src/main/exporters/pdfExporter.ts` | 인라인 Base64 이미지·KaTeX CSS·Mermaid 스크립트를 포함한 인쇄용 HTML → `webContents.printToPDF` |
| DOCX 내보내기 | `src/main/exporters/docxExporter.ts` | `remark-parse` + `remark-gfm` MDAST 순회 → `docx` 패키지 OOXML 바이너리 |
| 검색·메타 추출 | `src/main/services/frontmatterParser.ts` | YAML Frontmatter 읽기 전용 파싱 및 검색 색인용 `plainText` 추출 |

---

## 실행 절차

### 1. AST 플러그인 및 살균 스키마 변경
- 뷰어와 PDF 양쪽에서 공유할 Markdown 구문 보정 로직은 `src/shared/remark*.ts`에 순수 MDAST 변환 플러그인으로 작성한다.
  - `code`, `inlineCode`, 링크 URL 내부 문자열이 변형되지 않도록 방문 노드 타입을 제한한다(`src/shared/remarkKoreanEmphasis.ts` 참조).
- 커스텀 HAST 태그나 속성을 추가하는 경우 `markdownPipeline.ts`와 `printTemplate.ts`의 `SANITIZE_SCHEMA`(`rehype-sanitize`)에 허용 태그·속성 목록을 최소 범위로 추가한다. `script`, `iframe`, 인라인 이벤트 핸들러(`on*`)는 추가하지 않는다.
- 본문 보조 블록(콜아웃, 각주 등)을 새로 도입할 때 내부 소제목이 우측 목차 패널에 노출되지 않아야 한다면 `inSecondaryBlock` 판별 조건에 추가한다.
- 신규 구문에 특수 기호가 포함되어 통합 검색 스니펫을 오염시키는 경우 `frontmatterParser.ts`의 `extractPlainText` 정규식을 함께 보강한다.

### 2. 로컬 리소스 및 외부 패키지 번들링 확인
- 로컬 이미지·첨부 경로 해석은 다음 방식을 유지한다:
  - 뷰어(`markdownPipeline.ts`): `buildAssetUrl`을 통해 `md-asset://local?doc=...&ref=...` 생성 (Main 프로토콜 핸들러가 `resolveSafeAssetPath` 검증)
  - PDF(`printTemplate.ts`): `resolveSafeAssetPath` 검증 후 Base64 Data URL 인라인 삽입, 폰트·스크립트 로컬 경로는 `pathToFileURL(...).href` 사용(`file:////` 중복 슬래시 금지)
  - DOCX(`docxExporter.ts`): `resolveSafeAssetPath` 검증 후 지원 포맷(`png`, `jpg`, `gif`, `bmp`) 확인 및 `MAX_IMAGE_WIDTH_PX`(`560px`) 비율 축소 적용
- `printTemplate.ts` 또는 `docxExporter.ts`(Main 프로세스)에서 새로운 ESM-only 패키지(`remark-*`, `rehype-*`, `unist-*` 등)를 import하는 경우, `electron.vite.config.ts`의 `MAIN_BUNDLED_ESM_DEPS` 배열에 반드시 패키지명을 추가한다.
- 패키징 후 파일시스템 경로로 읽어야 하는 정적 에셋을 추가하면 `electron-builder.yml`의 `asarUnpack`에 등록하고 `resolvePackageAsset`(`app.asar.unpacked` 우선 탐색)을 통해 경로를 해석한다.

### 3. 뷰어 후처리 및 테마·폰트 프리셋 동기화
- Shiki 지원 언어를 추가할 때는 `src/renderer/lib/markdownPipeline.ts`의 `PRELOADED_LANGS` 배열에 등록한다(미등록 언어는 `'text'`로 폴백됨).
- Mermaid 렌더링 로직(`MarkdownViewer.tsx`, `printTemplate.ts`)을 수정할 때는 `securityLevel: 'strict'`를 유지하고, 렌더 성공·실패 시 생성된 임시 요소(`renderId`, `d${renderId}`) 정리 코드를 유지하며, PDF 인쇄 템플릿에서는 완료 후 `window.__MD_EXPORT_READY__ = true`가 항상 설정되도록 `finally` 블록을 보장한다.
- 신규 테마를 추가하거나 색상 토큰을 변경할 때는 아래 4개 지점을 함께 갱신한다:
  1. `src/renderer/lib/themes.ts`: `AppThemeId` 유니온 및 `THEME_PRESETS` (`isDark`, `shikiTheme`, `mermaidTheme`)
  2. `src/renderer/lib/markdownPipeline.ts`: `createHighlighter`의 `themes` 배열에 해당 `shikiTheme` 포함 확인
  3. `src/renderer/styles/globals.css`: `:root[data-theme='<id>']` 블록에 모든 `--md-*` CSS 변수 정의
  4. `src/renderer/components/MarkdownEditor.tsx`: `getThemePreset(theme).isDark` 분기 호환 확인
- 신규 글꼴 프리셋을 추가할 때는 `src/renderer/lib/fonts.ts`의 `FontPresetId` 및 `FONT_PRESETS`를 수정하고, 사용자 입력 폰트명은 `resolveFontFamily`의 살균 로직을 거치게 한다.

---

## 검증 방법

1. 파이프라인별 단위 테스트를 추가·갱신하고 실행한다:
   - 뷰어 렌더링 및 XSS 살균 검증: `tests/markdownPipeline.test.ts`
   - PDF 인쇄 HTML 및 리소스 URL 검증: `tests/printTemplate.test.ts`
   - DOCX OOXML 버퍼 생성(`PK\x03\x04` 시그니처 포함) 검증: `tests/docxExporter.test.ts`
   - 텍스트 매핑·부연 설명 삽입 위치 검증: `tests/textApply.test.ts`
2. 전체 정합성 및 번들 빌드 검증:
   ```bash
   node .agents/skills/write-and-verify-tests/scripts/verify-architecture.mjs
   npm run typecheck && npm run lint && npm test && npm run build
   ```
