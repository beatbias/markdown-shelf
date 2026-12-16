---
description: Markdown Shelf 프로젝트의 아키텍처 경계, 필수 준수 사항, 금지 사항 및 검증 기준을 정의하는 최상위 에이전트 규칙
---

# Markdown Shelf 에이전트 개발 규칙

본 문서는 `markdown-shelf` 저장소에서 작업하는 AI 에이전트가 일관된 아키텍처와 코드 품질을 유지하기 위해 상시 준수해야 하는 기준을 정의한다.

---

## 1. 아키텍처 및 디렉터리 경계

애플리케이션은 Electron 33, React 18, Zustand 5, TypeScript 5.7 기반의 크로스 플랫폼(macOS·Windows) 데스크톱 프로그램이며, 4개의 소스 계층과 단위 테스트 스위트로 분리된다.

| 경로 | 실행 컨텍스트 | 허용 경로 별칭 | 역할 및 의존성 경계 |
| --- | --- | --- | --- |
| `src/main/` | Electron Main (Node.js) | `@shared/*` | 앱 생명주기, IPC 핸들러, `CatalogStore`(`sql.js`), `WorkspaceService`, `FileWatcherManager`(`chokidar`), `SettingsService`(`safeStorage`), `GeminiService`, `WslService`, PDF/DOCX 내보내기, `md-asset://` 프로토콜 |
| `src/preload/` | Isolated Preload | `@shared/*` | `contextBridge.exposeInMainWorld('mdApi', api)` 단일 브리지 노출 및 `Window.mdApi` 전역 타입 선언 |
| `src/renderer/` | Chromium Sandbox (DOM) | `@shared/*`, `@renderer/*` | React UI 컴포넌트, Zustand 스토어(`useAppStore`), 탭 순수 상태(`tabState.ts`), Markdown 렌더링(`markdownPipeline.ts`), 테마·폰트·텍스트 반영 유틸리티 |
| `src/shared/` | 프로세스 간 공유 | 상대 경로 | 공유 DTO·인터페이스(`types.ts`), IPC 채널 및 계약(`ipcContract.ts`), 경로 검증(`pathGuard.ts`), WSL 경로 유틸리티(`wslPath.ts`), 공통 `remark` 플러그인 |
| `tests/` | Vitest (`environment: 'node'`) | `@shared/*`, `@renderer/*` | Main 서비스, 공유 유틸리티, `src/renderer/lib/*`, `src/renderer/store/tabState.ts` 대상 단위 테스트 |

---

## 2. 준수 항목

### 타입 및 컴파일 경계
- 모든 TypeScript 파일은 `strict: true` 및 `@typescript-eslint/no-explicit-any: error` 기준을 충족하도록 명시적 인터페이스와 타입 가드를 작성한다. 사용하지 않는 함수 매개변수는 `_event`와 같이 `_` 접두사를 붙인다.
- `tsconfig.node.json`(`lib: ["ES2022"]`, DOM 미포함)은 `src/renderer/lib/**/*`와 `src/renderer/store/tabState.ts`를 함께 컴파일한다. 해당 경로의 모듈은 브라우저 DOM 전역 객체에 직접 의존하지 않는 순수 함수로 작성한다.
- 외부 환경 의존성(Electron `shell`, `safeStorage`, `@google/genai` 클라이언트, `wsl.exe` 실행기)을 사용하는 Main 서비스는 생성자 인자로 인터페이스(`ShellBridge`, `SecretCipher`, `GeminiClientFactory`, `WslCommandRunner`)를 주입받아 단위 테스트에서 대체 가능하도록 구현한다.

### 프로세스 통신 및 보안 격리
- 렌더러와 메인 프로세스 간 통신은 반드시 `src/shared/ipcContract.ts`의 `IPC_CHANNELS` 상수와 `MdApi` 인터페이스를 통해 정의하고, `src/preload/index.ts`와 `src/main/ipcHandlers.ts`를 1:1로 동기화한다.
- 모든 `BrowserWindow`(메인 창, 스플래시 창, PDF 인쇄용 비표시 창 포함)는 `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` 옵션을 유지한다.
- 파일 읽기·쓰기·생성·이름 변경·이동·휴지통 이동, 내보내기 대상 문서 로드, `md-asset://` 로컬 리소스 응답 전에는 반드시 `src/shared/pathGuard.ts`의 `isPathWithinRoot`, `isPathWithinAnyRoot`, `resolveSafeAssetPath`, `isValidEntryName`으로 워크스페이스 루트 하위 여부를 검증한다.
- Gemini API Key는 `SettingsService`에서 Electron `safeStorage`로 암호화하여 저장하고, 렌더러에는 등록 여부(`hasGeminiApiKey`)와 마스킹 문자열(`geminiApiKeyMasked`)만 반환한다.
- 외부 URL 열기(`shell.openExternal` 및 `setWindowOpenHandler`)는 `http://`와 `https://` 스킴만 허용한다.

### 데이터 무결성 및 상태 동기화
- 원본 Markdown 파일의 YAML Frontmatter는 읽기 전용으로만 파싱하며, 앱 내 카테고리·커스텀 태그·즐겨찾기·책갈피 조작은 원본 파일을 수정하지 않고 SQLite(`CatalogStore`)에만 기록한다.
- `CatalogStore`에서 데이터를 변경한 뒤에는 메모리 검색 인덱스 캐시를 무효화(`invalidateIndexCache`)하고 `.tmp` 임시 파일 경유 원자적 저장(`persist` 또는 일괄 처리 후 `flush`)을 수행한다.
- `useAppStore`에서 탭 목록(`tabs`)이나 활성 탭(`activeTabId`)을 갱신할 때는 반드시 `commitTabs` 헬퍼를 거쳐 최상위 투영 상태(`activeDocument`, `editorContent`, `isDirty`, `hasExternalConflict`)를 동기화한다.
- 문서를 디스크에 저장할 때는 `restoreOriginalLineEndings`를 호출하여 원본 문서의 개행 방식(`CRLF` 또는 `LF`)을 보존한다.

### 크로스 플랫폼 및 스타일 일관성
- macOS(`darwin`)와 Windows(`win32`) 환경을 모두 고려한다. 단축키 라벨은 `getModKeyLabel(runtimeInfo?.platform)`을 사용하고, WSL 관련 UI와 기능은 Windows 환경에서만 노출·실행한다.
- UI 색상은 `src/renderer/styles/globals.css`에 정의된 5종 테마(`light`, `sepia`, `dark`, `nord`, `forest`) CSS 변수(`--md-*`)를 우선 사용한다.

---

## 3. 금지 항목

- `any` 타입 선언, `@ts-ignore` / `@ts-expect-error`를 이용한 타입 오류 은폐, 빈 `catch` 블록을 통한 치명적 런타임 오류 무시를 금지한다(폴백 의도가 명확한 경우 주석으로 사유 명시).
- `src/renderer/lib/*`, `src/renderer/store/tabState.ts`, `src/shared/*`에서 `window`, `document`, `localStorage`, `HTMLElement` 등 DOM 전용 전역 타입·객체를 직접 참조하지 않는다.
- `src/renderer/*`에서 `electron`, `fs`, `child_process`, `sql.js`, `chokidar` 등 Node/Main 전용 모듈이나 `src/shared/pathGuard.ts`를 직접 import하지 않는다.
- `src/main/*` 또는 `src/preload/*`에서 `@renderer/*` 경로 별칭이나 React 컴포넌트·Zustand 스토어를 import하지 않는다.
- `ipcRenderer` 전체 객체를 `contextBridge`로 노출하거나 계약에 없는 임의 문자열 채널을 사용하지 않는다.
- 등록된 워크스페이스 외부 경로의 파일 접근을 허용하거나, WSL UNC 경로(`\\wsl.localhost\...`, `\\wsl$\...`) 워크스페이스에서 파일·폴더 삭제를 실행하지 않는다.
- WSL 명령 실행 시 `exec` 또는 `shell: true` 문자열 결합 방식을 사용하지 않는다(반드시 `isValidWslDistroName` 검증 후 `execFile` 인자 배열 사용).
- API Key 평문을 렌더러 상태, `localStorage`, IPC 페이로드, 로그, 평문 설정 파일에 저장하거나 반환하지 않는다.
- 카테고리·태그·즐겨찾기·책갈피 변경 시 사용자의 원본 Markdown 파일을 임의로 덮어쓰지 않는다.
- Markdown HTML 변환 시 `rehype-sanitize` 단계를 생략하거나 Mermaid의 `securityLevel: 'strict'` 설정을 완화하지 않는다.
- `electron-builder.yml`에서 패키징 제외(`!node_modules/...`)된 프론트엔드 전용 패키지를 외부화된 Main 프로세스 런타임에서 참조하지 않으며, 버전 관리 대상인 `build/` 아이콘·스플래시 리소스 폴더를 삭제하지 않는다.

---

## 4. 변경 검증 절차

코드 수정 후 작업 범위에 따라 아래 커맨드를 순서대로 실행하여 통과 여부를 확인한다.

```bash
# 1. Node(Main/Preload/Shared/Lib/Tests) 및 Web(Renderer) 타입 검사
npm run typecheck

# 2. ESLint 정적 규칙 검사 (src, tests)
npm run lint

# 3. Vitest 단위 테스트 스위트 실행
npm test

# 4. 번들링 구성·의존성·진입점 변경 시 프로덕션 빌드 검증
npm run build
```

---

## 5. 도메인별 세부 규칙 및 작업 스킬 참조

수정 대상 도메인에 따라 아래 세부 규칙과 절차 스킬을 함께 확인한다.

### 도메인 세부 규칙 (`.agents/rules/`)
- `.agents/rules/security-and-ipc.md`: IPC 계약, 샌드박스, `pathGuard`, `md-asset://`, WSL 제약, `safeStorage` 보안 규칙
- `.agents/rules/storage-and-indexing.md`: `CatalogStore`(`sql.js`), Frontmatter 파싱, 증분 색인, `chokidar` 감시 규칙
- `.agents/rules/renderer-and-markdown.md`: 듀얼 `tsconfig` 경계, 탭·Zustand 상태, `unified` 렌더링, Mermaid/Shiki/CodeMirror, 5종 테마 규칙
- `.agents/rules/build-and-packaging.md`: `electron-vite` ESM 번들링, `electron-builder` ASAR 패키징, Portable 경로, OS 분기 규칙

### 작업 절차 스킬 (`.agents/skills/`)
- `add-ipc-endpoint` (`.agents/skills/add-ipc-endpoint/SKILL.md`): 신규 IPC 채널·이벤트 추가 및 Main↔Preload↔Renderer 연동 절차
- `extend-markdown-and-export` (`.agents/skills/extend-markdown-and-export/SKILL.md`): Markdown 문법, 뷰어 렌더링, 테마, PDF/DOCX 내보내기 파이프라인 확장 절차
- `manage-catalog-and-tabs` (`.agents/skills/manage-catalog-and-tabs/SKILL.md`): SQLite 카탈로그 스키마·검색 수정 및 다중 문서 탭 상태 전이 변경 절차
- `write-and-verify-tests` (`.agents/skills/write-and-verify-tests/SKILL.md`): DI 기반 Vitest 단위 테스트 작성 및 크로스 플랫폼 정합성 검증 절차
