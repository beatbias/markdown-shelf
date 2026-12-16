---
trigger: model_decision
description: IPC 채널, Preload 브리지, BrowserWindow 생성, 파일시스템 경로 검증(pathGuard), 로컬 리소스 프로토콜(md-asset), WSL 연동, Gemini API Key 암호화 설정 코드를 작성하거나 검토할 때 적용한다.
---

# 보안 경계 및 IPC 통신 규칙

## 적용 대상 파일
- `src/shared/ipcContract.ts`, `src/shared/types.ts`, `src/shared/pathGuard.ts`, `src/shared/wslPath.ts`
- `src/preload/index.ts`, `src/preload/index.d.ts`
- `src/main/index.ts`, `src/main/ipcHandlers.ts`
- `src/main/services/workspaceService.ts`, `src/main/services/wslService.ts`, `src/main/services/settingsService.ts`, `src/main/services/geminiService.ts`
- `src/main/exporters/exportOrchestrator.ts`, `src/main/exporters/pdfExporter.ts`, `src/main/exporters/printTemplate.ts`, `src/main/exporters/docxExporter.ts`

---

## 준수 항목

### 1. BrowserWindow 격리 및 IPC 계약
- 모든 `BrowserWindow`(메인 창, `splashWindow.ts`, `pdfExporter.ts`의 비표시 인쇄 창 포함) 생성 시 `webPreferences`에 `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`를 명시한다.
- 새 창 열기 요청(`win.webContents.setWindowOpenHandler`)은 항상 `{ action: 'deny' }`를 반환하고, `/^https?:\/\//i`와 일치하는 URL만 `shell.openExternal`로 전달한다.
- IPC 채널 식별자는 `src/shared/ipcContract.ts`의 `IPC_CHANNELS` 상수 객체에만 정의하며 `<도메인>:<동작>`(요청-응답) 또는 `event:<이름>`(Main→Renderer 단방향 알림) 명명 규칙을 따른다.
- `MdApi` 인터페이스 시그니처, `src/preload/index.ts`의 `api` 구현체, `src/main/ipcHandlers.ts`의 `ipcMain.handle` 등록부는 매개변수 타입과 반환 타입을 일치시킨다.
- Main→Renderer 이벤트 구독 함수(`ipcRenderer.on`)는 리스너 래퍼를 등록한 뒤 `ipcRenderer.removeListener`를 호출하는 해제 함수를 반환한다. Main에서 이벤트를 송신할 때는 `mainWindow && !mainWindow.isDestroyed()` 여부를 먼저 확인한다.

### 2. 워크스페이스 경로 격리 (`pathGuard.ts`)
- 렌더러로부터 전달받은 모든 파일·디렉터리 경로는 `normalizeAbsolutePath`로 정규화한 뒤 `isPathWithinRoot` 또는 `isPathWithinAnyRoot(..., workspaceService.getAllowedRoots())`를 통과한 경우에만 파일시스템 작업을 수행한다.
- 파일·폴더 생성(`createEntry`) 및 이름 변경(`renameEntry`) 시 입력 이름은 `isValidEntryName`으로 공백, `.` / `..`, 제어 문자(ASCII 32 미만), 금지 특수문자(`[<>:"/\\|?*]`) 포함 여부를 검증한다.
- Markdown 본문 내 로컬 이미지·첨부 참조는 뷰어(`md-asset://` 프로토콜 핸들러), PDF(`printTemplate.ts`), DOCX(`docxExporter.ts`) 모두 `resolveSafeAssetPath(docFilePath, assetRef, allowedRoots)`를 통과한 경로만 읽는다.

### 3. WSL 경로 처리 및 실행 제약 (`wslPath.ts`, `wslService.ts`)
- WSL 배포판 이름(`distro`)을 외부 프로세스 인자나 UNC 경로 조립에 사용하기 전에는 반드시 `isValidWslDistroName`으로 허용 문자(`/^[a-zA-Z0-9._-]+$/`, 최대 128자)를 검증한다.
- `wsl.exe` 실행은 `execFile`에 문자열 배열 인자(`['-d', distro, '--', ...]`)와 `timeout`, `windowsHide: true`, `encoding: 'buffer'` 옵션을 지정하여 호출하고, 출력 버퍼는 `decodeWslOutput`을 통해 UTF-16LE / UTF-8을 판별해 디코딩한다.
- WSL UNC 경로(`\\wsl.localhost\...`, `\\wsl$\...`)는 macOS/Linux 테스트 런타임에서도 경로 구조가 깨지지 않도록 `path.win32` 규칙으로 정규화하고 대소문자 비구분 키(`toComparablePath`)로 비교한다.

### 4. 민감 정보 암호화 및 API 입력 검증 (`settingsService.ts`, `geminiService.ts`)
- Gemini API Key는 `SecretCipher`(`safeStorage`)가 사용 가능한 경우(`isAvailable() === true`)에만 암호화하여 `settings.json`의 `geminiApiKeyEncrypted` 필드에 저장한다.
- 렌더러 조회용 DTO(`AppSettingsView`)에는 `hasGeminiApiKey: boolean`과 `maskApiKey`를 거친 마스킹 문자열만 포함하며, 평문 키 반환 메서드(`getDecryptedGeminiApiKey`)는 Main 프로세스 내부 서비스에서만 호출한다.
- 사용자가 입력한 모델 식별자는 저장 및 호출 전에 `normalizeGeminiModelId`를 거쳐 URL·접두사(`models/`)·메서드 접미사(`:generateContent`)를 정규화하고, 모델 입력란에 실수로 입력된 API Key(`AIza...`)를 거부한다.

---

## 금지 항목

- `preload`에서 `ipcRenderer`, `fs`, `path`, `process.env` 객체를 그대로 `contextBridge.exposeInMainWorld`에 노출하지 않는다.
- `ipcRenderer.removeAllListeners`를 호출하여 다른 구독자의 이벤트 리스너까지 일괄 해제하지 않는다.
- `pathGuard` 검증을 거치지 않은 사용자 입력 경로로 `fs.readFile*`, `fs.writeFile*`, `fs.renameSync`, `fs.mkdirSync`, `shell.trashItem`, `shell.showItemInFolder`, `net.fetch`를 호출하지 않는다.
- 워크스페이스 루트 디렉터리 자체(`toComparablePath(target) === toComparablePath(ws.rootPath)`)의 이름 변경이나 삭제를 허용하지 않는다.
- WSL UNC 경로(`isWslUncPath`가 `true`인 워크스페이스 또는 대상 경로)에 대해 `trashEntry`, `fs.unlink*`, `fs.rm*` 등 삭제 동작을 허용하지 않는다.
- `child_process.exec` 또는 `spawn(..., { shell: true })`에 사용자 입력(배포판 이름, 경로 등)을 문자열 결합하여 전달하지 않는다.
- `safeStorage.isEncryptionAvailable()`이 `false`일 때 API Key를 평문이나 단순 인코딩(Base64 단독 등) 형태로 디스크에 기록하지 않는다.
- `EXTERNAL_OPEN_URL` 핸들러에서 `file://`, `javascript:`, `data:`, 커스텀 프로토콜 URL 열기를 허용하지 않는다.
