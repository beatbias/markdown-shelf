---
trigger: model_decision
description: 의존성 패키지 추가, electron.vite.config.ts 번들링 설정, electron-builder.yml 패키징, 정적 리소스(WASM·KaTeX·Mermaid·아이콘) 경로, Portable 모드 또는 OS별 배포 스크립트를 수정할 때 적용한다.
---

# 빌드, 번들링 및 배포 패키징 규칙

## 적용 대상 파일
- `package.json`, `electron.vite.config.ts`, `electron-builder.yml`
- `tsconfig.json`, `tsconfig.node.json`, `tsconfig.web.json`, `vitest.config.ts`, `eslint.config.mjs`
- `scripts/generate-icon.mjs`, `scripts/after-pack.cjs`, `build/*`
- `src/main/index.ts`, `src/main/services/appDataPath.ts`, `src/main/services/catalogStore.ts`, `src/main/exporters/printTemplate.ts`

---

## 준수 항목

### 1. Main 프로세스 ESM 의존성 번들링 (`electron.vite.config.ts`)
- `electron-vite`의 `main` 및 `preload` 타깃은 `externalizeDepsPlugin`을 통해 기본적으로 `node_modules` 패키지를 외부 참조로 남긴다.
- `src/main/*` 또는 Main에서 import하는 `src/shared/*` 파일에 ESM-only 패키지(예: `unified`, `remark-*`, `rehype-*`, `unist-*`, `mdast-*` 생태계 패키지)를 새로 도입할 때는 `electron.vite.config.ts`의 `MAIN_BUNDLED_ESM_DEPS` 배열에 패키지명을 추가하여 Main 번들에 인라인 포함시킨다.
- 경로 별칭(`@shared`, `@renderer`)을 변경할 때는 `electron.vite.config.ts`, `vitest.config.ts`, `tsconfig.node.json`, `tsconfig.web.json`을 함께 갱신한다.

### 2. ASAR 패키징 제외 목록 및 언팩 리소스 탐색 (`electron-builder.yml`)
- `electron-builder.yml`의 `files` 섹션은 배포 용량 절감을 위해 Renderer 번들에 이미 인라인된 프론트엔드 전용 패키지(`shiki`, `@codemirror/*`, `lucide-react`, `react`, `react-dom`, `zustand`, `pretendard` 등)를 ASAR 아카이브에서 제외(`!node_modules/...`)한다. Main 프로세스 런타임에서 외부 모듈로 로드되어야 하는 패키지는 제외 목록에 넣지 않는다.
- 런타임에 파일시스템 절대 경로 또는 `file://` URL로 직접 접근해야 하는 패키지 내부 정적 리소스(`sql.js/dist/sql-wasm.wasm`, `katex/dist/**`, `mermaid/dist/mermaid.min.js`)는 `electron-builder.yml`의 `asarUnpack`에 등록되어 있어야 한다.
- 코드에서 언팩 리소스를 탐색할 때는 패키징 환경 경로(`path.join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', ...)`)를 먼저 검사한 뒤 개발 환경 경로(`path.resolve(process.cwd(), 'node_modules', ...)`)로 폴백한다(`resolveSqlWasmPath`, `resolvePackageAsset` 패턴 준수).

### 3. 런타임 데이터 경로 및 아이콘·PE 리소스 관리
- 사용자 데이터 저장 위치(`catalog.sqlite`, `settings.json`)는 `src/main/services/appDataPath.ts`의 `resolveDataLocation(process.env, app.getPath('userData'))`을 통해서만 결정한다. Windows Portable 실행파일 구동 시 주입되는 `PORTABLE_EXECUTABLE_DIR`이 존재하면 `<실행파일 폴더>/data`를 사용하고, 그 외에는 OS `userData` 경로를 사용한다.
- 루트의 `build/` 디렉터리(`icon.icns`, `icon.ico`, `icon.png`, `splash.bmp`)는 `electron-builder`의 `buildResources` 입력 경로이자 버전 관리 추적 대상이다. 산출물 출력 경로는 `out/`(번들)과 `release/`(설치파일)로 분리되어 있다.
- Windows 패키징(`win.signAndEditExecutable: false`) 시 실행파일 아이콘과 버전 메타데이터는 `scripts/after-pack.cjs` 훅(`pe-library`, `resedit`)이 주입하므로, 제품명·아이콘 경로 변경 시 `electron-builder.yml`과 `scripts/after-pack.cjs`를 함께 확인한다.

### 4. macOS 및 Windows 플랫폼 생명주기 분기 (`src/main/index.ts`)
- macOS(`process.platform === 'darwin'`)에서는 표준 애플리케이션 메뉴(`편집` 복사/붙여넣기/실행 취소 단축키 활성화용)를 설정하고, 모든 창이 닫혀도(`window-all-closed`) 프로세스를 종료하지 않으며 `activate` 이벤트에서 창을 재생성한다.
- Windows(`process.platform === 'win32'`)에서는 모든 창이 닫히면 `app.quit()`을 호출하며, 단일 인스턴스 잠금(`app.requestSingleInstanceLock`)으로 중복 실행 시 기존 창(또는 초기화 중인 스플래시 창)을 포커스한다.

---

## 금지 항목

- ESM-only 패키지를 `MAIN_BUNDLED_ESM_DEPS`에 등록하지 않은 채 `src/main`에서 정적 import하여 런타임 `ERR_REQUIRE_ESM` 오류를 유발하지 않는다.
- `electron-builder.yml`에서 `!node_modules/...`로 제외된 패키지를 Main 또는 Preload 코드에서 import하지 않는다.
- `app.getPath('userData')`를 개별 서비스에서 직접 호출하여 Portable 모드의 데이터 격리(`PORTABLE_EXECUTABLE_DIR`)를 우회하지 않는다.
- `build/` 디렉터리를 `.gitignore`에 추가하거나 빌드 정리 작업 중 삭제하지 않는다.
- 네이티브 C++ 애드온 패키지(예: `better-sqlite3`, `node-pty`, `sharp`)를 도입할 때 크로스 플랫폼 리빌드 및 ASAR 언팩 영향 검토 없이 임의 추가하지 않는다(현재 SQLite는 순수 WASM 기반 `sql.js`, 아이콘 생성은 내장 Node 모듈 기반으로 네이티브 컴파일 의존성 없이 유지됨).
