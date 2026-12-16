---
name: write-and-verify-tests
description: >-
  신규 기능 또는 버그 수정에 대한 Vitest 단위 테스트를 작성하거나, 코드·의존성·패키징 변경 후 아키텍처 경계 및 전체 품질 검증(typecheck, lint, test, build)을 수행할 때 사용한다.
---

# 단위 테스트 작성 및 아키텍처 검증 절차

`markdown-shelf`의 단위 테스트(`tests/*.test.ts`)는 브라우저 에뮬레이터 없이 Node 런타임(`vitest.config.ts`의 `environment: 'node'`)에서 고속 실행되도록 설계되어 있다.

---

## 1. 레이어별 테스트 작성 패턴

### Main 프로세스 서비스 테스트 (`CatalogStore`, `WorkspaceService`, `SettingsService`, `GeminiService`, `WslService`)
- 전역 모듈 모킹(`vi.mock('electron')`) 대신 서비스 생성자에 정의된 의존성 인터페이스의 테스트 대역을 주입한다:
  - `SettingsService(tempDir, mockCipher)` → `SecretCipher` 주입 (`tests/settingsService.test.ts` 참조)
  - `GeminiService(settingsService, mockClientFactory)` → `GeminiClientFactory` 주입 (`tests/geminiService.test.ts` 참조)
  - `WorkspaceService(catalogStore, mockShellBridge, onRefresh)` → `ShellBridge` 주입 (`tests/workspaceService.test.ts` 참조)
  - `WslService(mockRunner)` → `WslCommandRunner` 주입 (`tests/wslService.test.ts` 참조)
- 파일시스템과 SQLite를 사용하는 테스트는 `beforeEach`에서 `fs.mkdtempSync(path.join(os.tmpdir(), 'markdown-shelf-...'))`로 격리된 임시 폴더를 만들고, `afterEach`에서 서비스 종료(`service.dispose()`, `store.close()`) 후 `fs.rmSync(tempDir, { recursive: true, force: true })`로 정리한다.

### 공유 유틸리티 및 Renderer 순수 로직 테스트 (`pathGuard`, `wslPath`, `markdownPipeline`, `textApply`, `fonts`, `tabState`)
- UI 컴포넌트 내부에 복잡한 텍스트 계산·상태 전이·경로 파싱을 넣지 않고 `src/shared/*`, `src/renderer/lib/*`, `src/renderer/store/tabState.ts`의 순수 함수로 분리하여 직접 import해 검증한다.
- 크로스 플랫폼 주의사항:
  - 테스트는 macOS(`darwin`)와 Windows(`win32`) 양쪽에서 실행될 수 있다.
  - `process.platform === 'win32'`일 때만 동작하는 분기(예: `WslService.listDistros`의 호스트 OS 가드, 드라이브 문자 경로 해석)는 플랫폼 조건을 확인하거나 플랫폼 독립적인 함수(`parseWslVerboseList`, `decodeWslOutput`, `buildWslUncPath`, `tabState` 경로 처리) 단위로 분리해 단언한다.
  - WSL UNC 경로(`\\wsl.localhost\Ubuntu\...`)는 비-Windows 환경에서도 `pathGuard`와 `wslPath`에서 정상 정규화·차단되어야 하므로 플랫폼 무관하게 항상 단언한다.

### 내보내기 파이프라인 테스트 (`printTemplate`, `docxExporter`)
- PDF 파이프라인은 Electron `BrowserWindow` 없이 검증 가능한 `buildPrintableHtml`을 호출해 생성된 HTML의 목차, 수식 CSS, `mermaid.min.js` 참조, `file:///` 형식(중복 슬래시 `file:////` 미발생), 로컬 이미지 Base64 변환 및 외부 경로 차단을 검증한다.
- DOCX 파이프라인은 `generateDocxBuffer`를 호출해 반환된 `Buffer`의 길이와 OOXML ZIP 매직 바이트(`0x50, 0x4b, 0x03, 0x04`) 및 예외 없는 변환을 검증한다.

---

## 2. 결정론적 아키텍처 경계 및 전체 검증 실행

코드 변경 또는 의존성·빌드 설정 수정 후 아래 절차를 순서대로 실행한다.

### 단계 1: 아키텍처 경계 정적 검증 스크립트 실행
다음 스크립트는 IPC 채널 계약 누락, 렌더러/메인 모듈 경계 침범, Main 프로세스 ESM 번들링(`MAIN_BUNDLED_ESM_DEPS`) 누락, `electron-builder.yml` 패키징 제외 충돌, 필수 정적 리소스 존재 여부를 자동 검사한다.

```bash
node .agents/skills/write-and-verify-tests/scripts/verify-architecture.mjs
```
- 스크립트 파일: [verify-architecture.mjs](./scripts/verify-architecture.mjs)

### 단계 2: 듀얼 TypeScript 타입체크 실행
```bash
npm run typecheck
```
- `tsconfig.node.json`(DOM 미포함)과 `tsconfig.web.json`(DOM 포함) 양쪽 모두 에러 0건이어야 한다.

### 단계 3: ESLint 및 Vitest 단위 테스트 실행
```bash
npm run lint
npm test
```
- 특정 파일만 우선 확인할 때는 `npx vitest run tests/<파일명>.test.ts`를 실행한 뒤 최종적으로 전체 `npm test`를 실행한다.

### 단계 4: 프로덕션 번들 빌드 검증
진입점, `electron.vite.config.ts`, `package.json` 의존성, 지연 로드(`React.lazy`) 구성을 변경한 경우 번들 생성까지 확인한다.
```bash
npm run build
```
