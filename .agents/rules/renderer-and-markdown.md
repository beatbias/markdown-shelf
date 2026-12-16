---
trigger: model_decision
description: Renderer 컴포넌트, Zustand 상태 스토어(useAppStore), 다중 문서 탭(tabState), Markdown 렌더링 파이프라인, 텍스트 치환(textApply), 테마·폰트·스타일(globals.css), PDF/DOCX 문서 내보내기(src/main/exporters) 코드를 작성하거나 검토할 때 적용한다.
---

# Renderer 상태 관리, Markdown 파이프라인 및 UI 규칙

## 적용 대상 파일
- `src/renderer/store/tabState.ts`, `src/renderer/store/useAppStore.ts`
- `src/renderer/lib/markdownPipeline.ts`, `src/renderer/lib/textApply.ts`, `src/renderer/lib/themes.ts`, `src/renderer/lib/fonts.ts`, `src/renderer/lib/platform.ts`
- `src/renderer/components/**/*.tsx`, `src/renderer/App.tsx`
- `src/renderer/styles/globals.css`, `src/shared/remarkHtmlBreaks.ts`, `src/shared/remarkKoreanEmphasis.ts`
- `src/main/exporters/exportOrchestrator.ts`, `src/main/exporters/pdfExporter.ts`, `src/main/exporters/printTemplate.ts`, `src/main/exporters/docxExporter.ts`

---

## 준수 항목

### 1. 듀얼 `tsconfig` 호환 순수 모듈 유지
- `src/renderer/lib/*`와 `src/renderer/store/tabState.ts`는 `tsconfig.node.json`(`DOM` 라이브러리 미포함) 및 Node 환경 Vitest 스위트에서 직접 컴파일·실행된다. 해당 파일들은 React, 브라우저 전역 객체(`window`, `document`, `localStorage`), `window.mdApi`에 의존하지 않는 순수 모듈로 유지한다.
- 런타임 환경 힌트 조회가 불가피한 경우에는 `src/renderer/lib/platform.ts`와 같이 별도 최소 인터페이스를 정의하고 `globalThis`에서 옵셔널 프로퍼티로 읽는다.

### 2. 다중 문서 탭 상태 및 줄바꿈 보존 (`tabState.ts`, `useAppStore.ts`)
- 탭 추가·활성화·닫기·순서 변경·경로 일괄 변경 로직은 `tabState.ts`에 불변 순수 함수로 구현하고 단위 테스트로 검증한다.
- 탭 식별자(`tab.id`)는 항상 `toTabId(filePath)`로 정규화해 비교한다.
- `useAppStore` 내부에서 `tabs` 또는 `activeTabId`를 변경할 때는 반드시 `commitTabs(nextTabs, nextActiveId)`를 호출하여 하위 호환 파생 상태(`activeDocument`, `editorContent`, `isDirty`, `hasExternalConflict`, 활성 탭 부재 시 `tocHeadings: []`)가 항상 일치하도록 유지한다.
- 수정 여부(`isDirty`) 판별은 개행 차이를 제외한 `isContentModified(editorContent, rawContent)`를 사용하고, 디스크 저장 시에는 `restoreOriginalLineEndings(editorContent, rawContent)`로 원본의 `CRLF` / `LF` 개행을 복원한다.
- 외부 파일 변경(`handleExternalFileChanged`) 수신 시 해당 탭이 `isDirty === true`이면 편집 중인 내용을 덮어쓰지 않고 `hasExternalConflict: true` 플래그만 설정한다.
- 비동기 검색(`runSearch`)과 같이 연속 호출되는 액션은 모듈 시퀀스 번호(`searchRequestSeq`)를 비교하여 늦게 도착한 이전 응답을 폐기한다.

### 3. Markdown 렌더링 파이프라인 및 XSS 방어 (`markdownPipeline.ts`, `MarkdownViewer.tsx`)
- `unified` 파이프라인은 `remarkParse` → `remarkGfm` → `remarkMath` → `remarkHtmlBreaks` → `remarkKoreanEmphasis` → `remarkRehype` → `rehypeKatex` → `rehypeSanitize(SANITIZE_SCHEMA)` → 커스텀 HAST 변환 → `rehypeStringify` 순서를 유지한다.
- 커스텀 `remark` 플러그인 작성 시 `code`, `inlineCode`, 링크 URL 내부 문자열이 훼손되지 않도록 대상 AST 노드 타입(`text`, `html` 등)을 명확히 한정한다.
- 콜아웃 블록(`> [!NOTE|TIP|IMPORTANT|WARNING|CAUTION]`)과 GFM 각주 섹션(`footnotes`) 내부의 헤딩 요소(`inSecondaryBlock === true`)에는 문서 목차 ID를 부여하지 않고 `TocHeading[]` 목록에서 제외한다.
- 로컬 이미지 상대 경로는 `buildAssetUrl(docFilePath, src)`를 통해 `md-asset://local?doc=...&ref=...` URL로 변환한다.
- Shiki 하이라이터는 `getHighlighterInstance()` 싱글턴 Promise를 재사용하고, 사전 로드된 언어(`PRELOADED_LANGS`)에 없는 코드 블록 언어는 `'text'`로 폴백한다.
- Mermaid 렌더링 시 `securityLevel: 'strict'`, `startOnLoad: false`, `suppressErrorRendering: true`를 설정하고, 렌더 성공 직후와 예외 발생 시 모두 임시 DOM 요소(`renderId`, `d${renderId}`)를 `cleanupMermaidArtifacts`로 제거한다.

### 4. 편집기, 텍스트 반영, 테마·폰트·플랫폼 UI
- `MarkdownEditor`(CodeMirror 6)는 초기 렌더러 번들 지연을 막기 위해 `App.tsx`에서 `React.lazy` 및 `Suspense`로 지연 로드한다. 탭 전환 시 인스턴스 격리를 위해 `key={activeTab.instanceId}`를 유지한다.
- CodeMirror 외부에서 `value` prop을 동기화할 때는 `isSyncingFromPropRef` 가드를 두어 `updateListener`에 의한 역방향 `onChange` 재호출 루프를 방지한다.
- Gemini 응답을 본문에 반영할 때는 `textApply.ts`의 정규화 인덱스 매핑 함수를 사용하며, 표 내부 문구에 부연 설명을 첨부할 때는 표 문법이 깨지지 않도록 표 마지막 행 아래(`findParagraphEndIndex`)에 콜아웃 블록을 배치한다.
- 테마 추가·변경 시 `src/renderer/lib/themes.ts`(`AppThemeId`, `THEME_PRESETS`), `src/renderer/lib/markdownPipeline.ts`(Shiki 프리로드 테마 목록), `src/renderer/styles/globals.css`(`:root[data-theme='...']` CSS 변수 세트) 세 곳을 함께 동기화한다.
- 사용자 지정 폰트 패밀리는 CSS 인젝션 방지를 위해 반드시 `resolveFontFamily`를 거친 값만 CSS 변수(`--md-font-doc`, `--md-font-ui`)에 주입한다.
- `localStorage` 접근은 항상 `try / catch`로 감싸고, 읽은 값은 허용 범위(`clampDocFontSize`, 패널 최소·최대 폭, 타입 가드 `isAppThemeId` / `isFontPresetId`)로 검증한다.
- UI 단축키 표기는 `getModKeyLabel(runtimeInfo?.platform)`을 사용하고, WSL 관련 버튼·모달 진입점은 `isWindowsPlatform(runtimeInfo?.platform)`일 때만 렌더링한다.

### 5. PDF 및 DOCX 내보내기 파이프라인 (`src/main/exporters/*`)
- 모든 내보내기 작업은 `ExportOrchestrator`의 `AbortController` 기반으로 실행하고 `single` / `batch` / `merge` 모드 진행 상태를 `EVENT_EXPORT_PROGRESS`로 통지하며, `batch` 출력 파일명 중복 시 덮어쓰지 않고 `resolveUniqueFilePath`로 번호 접미사를 부여한다.
- PDF 내보내기(`pdfExporter.ts`, `printTemplate.ts`)는 KaTeX 폰트 상대 경로를 `file://` 절대 URL로 치환(`readKatexCssWithAbsoluteFonts`)하고, `window.__MD_EXPORT_READY__` 신호를 대기(`signal?.aborted` 확인 포함, 최대 10초)한 뒤 `printToPDF`를 호출하며, `finally` 블록에서 비표시 `BrowserWindow.destroy()`와 `os.tmpdir()` 임시 HTML 파일 삭제를 수행한다.
- DOCX 내보내기(`docxExporter.ts`)의 `generateDocxBuffer`는 Electron 창 없이 순수 Node 환경에서 실행 가능하도록 유지하며, 누락·미지원·손상된 로컬 이미지는 예외 중단 대신 안내용 `TextRun`으로 대체하고 OS별 기본 서체(`darwin`: `Apple SD Gothic Neo` / `Menlo`, 그 외: `Malgun Gothic` / `Consolas`) 분기를 유지한다.

---

## 금지 항목

- `src/renderer/lib/*` 또는 `src/renderer/store/tabState.ts` 내부에서 `window`, `document`, `HTMLElement`, `localStorage`, `React`를 import하거나 직접 참조하지 않는다.
- `useAppStore`에서 `commitTabs`를 우회하여 `tabs`나 `activeTabId`만 부분 `set` 호출하지 않는다.
- 미저장 변경사항(`isDirty === true`)이 있는 탭을 `pendingCloseTabIds` 확인 절차 없이 즉시 제거하지 않는다.
- `rehype-sanitize`를 파이프라인에서 제거하거나 `SANITIZE_SCHEMA`에 `script`, `iframe`, `object`, `embed`, `on*` 이벤트 속성을 허용하지 않는다.
- `MarkdownViewer`의 비동기 `useEffect`(HTML 변환, Shiki/Mermaid 후처리)에서 언마운트 취소 플래그(`cancelled`) 확인 없이 DOM이나 React 상태를 갱신하지 않는다.
- 컴포넌트에 라이트/다크 전용 고정 배경색만 지정하여 `sepia`, `nord`, `forest` 테마에서 대비 불량을 유발하지 않는다(공통 표면은 `app-surface-*` 클래스 및 `--md-*` 변수 사용).
- PDF 내보내기 실패·취소 시 비표시 `BrowserWindow`나 임시 HTML 파일을 누수시키지 않으며, 단일 로컬 이미지 로드 실패로 전체 내보내기 작업을 중단시키지 않는다.
