---
name: add-ipc-endpoint
description: >-
  Electron Main 프로세스와 Renderer 프로세스 사이에 신규 IPC 채널(요청-응답 또는 단방향 이벤트)을 추가하거나 기존 MdApi 시그니처를 변경할 때 사용한다.
---

# IPC 엔드포인트 추가 및 변경 절차

`markdown-shelf`에서 렌더러는 `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false` 상태로 격리되어 있으므로 모든 프로세스 간 통신은 4개 계층(`shared` → `main` → `preload` → `renderer`)을 동시에 갱신해야 한다.

---

## 실행 절차

### 1. 공유 DTO 타입 정의 (`src/shared/types.ts`)
- 요청·응답 페이로드와 이벤트 객체를 명시적 `interface` 또는 유니온 `type`으로 선언한다.
- `any` 타입을 사용하지 않으며, 민감 정보(평문 API Key 등)가 렌더러 반환 타입에 포함되지 않도록 뷰 전용 타입(예: `AppSettingsView`)으로 분리한다.

### 2. 채널 상수 및 `MdApi` 계약 등록 (`src/shared/ipcContract.ts`)
- `IPC_CHANNELS` 상수 객체에 채널 문자열을 추가한다.
  - 요청-응답(`invoke` / `handle`): `<도메인>:<동작>` 형식 (예: `'bookmark:create'`, `'catalog:search'`)
  - Main → Renderer 단방향 알림(`send` / `on`): `'event:<이벤트명>'` 형식 (예: `'event:fileWatch'`)
- `MdApi` 인터페이스에 메서드를 선언한다.
  - 요청-응답 메서드는 항상 `Promise<T>`를 반환한다.
  - 이벤트 구독 메서드는 `(listener: (event: Payload) => void) => () => void` 시그니처(구독 해제 함수 반환)를 사용한다.

### 3. Main 서비스 로직 구현 (`src/main/services/*` 또는 `src/main/exporters/*`)
- 비즈니스 로직과 파일/DB 처리는 `ipcHandlers.ts`에 직접 작성하지 않고 도메인 서비스 메서드로 캡슐화한다.
- 외부 OS/네트워크 부수효과(Electron `shell`, `safeStorage`, 외부 CLI, SDK)는 생성자 인자 인터페이스로 주입받아 단위 테스트에서 대체 가능하게 유지한다.
- 파일·디렉터리 경로를 다루는 모든 메서드는 `src/shared/pathGuard.ts`의 `normalizeAbsolutePath`, `isPathWithinRoot`, `isPathWithinAnyRoot`, `isValidEntryName`으로 워크스페이스 경계를 먼저 검증한다.
- WSL 워크스페이스 경로(`isWslUncPath`)에 대해서는 삭제 작업을 차단하고, 배포판 이름은 `isValidWslDistroName`으로 검증한다.

### 4. Main IPC 핸들러 및 이벤트 송신 연결 (`src/main/ipcHandlers.ts`, `src/main/index.ts`)
- 신규 서비스를 추가한 경우 `IpcDependencies` 인터페이스에 필드를 추가하고 `src/main/index.ts`의 `bootstrap()`에서 인스턴스를 주입한다(종료 시 정리가 필요하면 `app.on('before-quit')`에 정리 호출 추가).
- `registerIpcHandlers` 내부에서 `ipcMain.handle(IPC_CHANNELS.<KEY>, (_event, ...args) => ...)`로 바인딩한다. 미사용 첫 번째 인자는 `_event`로 표기한다.
- 네이티브 대화상자(`dialog.showOpenDialog`, `dialog.showSaveDialog`) 호출 시 `getMainWindow()`가 존재하면 부모 창으로 전달하고 `null`일 때의 오버로드 분기도 함께 처리한다.
- Main에서 렌더러로 이벤트를 보낼 때는 `if (mainWindow && !mainWindow.isDestroyed())` 가드 안에서 `mainWindow.webContents.send(...)`를 호출한다.

### 5. Preload 브리지 구현 (`src/preload/index.ts`)
- `const api: MdApi = { ... }` 객체에 `ipcRenderer.invoke(IPC_CHANNELS.<KEY>, ...)` 또는 `ipcRenderer.on` + `removeListener` 래퍼를 추가한다.
- `window.mdApi` 전역 타입은 `src/preload/index.d.ts`가 `MdApi`를 참조하므로 자동으로 반영된다.

### 6. Renderer 상태 스토어 및 컴포넌트 연동 (`src/renderer/store/useAppStore.ts`, `src/renderer/App.tsx`)
- UI 컴포넌트에서 `window.mdApi`를 산발적으로 호출하기보다 `useAppStore` 액션에서 호출하고, 실패 시 `showToast('error', ...)`로 사용자 피드백을 일관되게 처리한다.
- Main 발신 이벤트 구독(`onFileWatch` 등)은 `src/renderer/App.tsx`의 최상위 `useEffect`에서 등록하고 클린업 함수에서 반환된 `unsub()`를 호출한다.

---

## 검증 방법

1. 아키텍처 및 IPC 대칭성 검사 실행:
   ```bash
   node .agents/skills/write-and-verify-tests/scripts/verify-architecture.mjs
   ```
2. 신규 서비스 메서드에 대한 단위 테스트를 `tests/<serviceName>.test.ts`에 추가한다.
3. 타입체커, 린터, 테스트를 순서대로 실행해 종료 코드 `0`을 확인한다:
   ```bash
   npm run typecheck && npm run lint && npm test
   ```
