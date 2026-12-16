# Markdown Shelf

Electron, React, TypeScript 기반의 Windows·macOS 데스크톱 Markdown 뷰어·편집기 및 문서 관리 애플리케이션입니다. 로컬 디렉터리(Windows 환경에서는 WSL 디렉터리 포함)를 워크스페이스로 등록해 Markdown 문서를 열람·편집하고, SQLite 기반 카탈로그 색인·검색·분류·위치 책갈피 관리와 PDF 및 Word(`.docx`) 내보내기를 수행합니다.

---

## 주요 기능

### 1. Markdown 렌더링 및 화면 제어
- **표준 및 확장 문법 렌더링**: `unified`(`remark-parse`, `remark-gfm`, `remark-math`, `remark-rehype`, `rehype-katex`, `rehype-sanitize`) 파이프라인을 통해 GFM 표·체크리스트·각주와 KaTeX 수식을 HTML로 변환합니다.
- **커스텀 구문 보정**: 표 셀 및 문단 내부의 `<br>` 태그를 줄바꿈 노드로 변환(`remarkHtmlBreaks`)하고, 괄호·따옴표 뒤에 한국어 조사가 결합될 때 CommonMark 파서에서 누락되는 `**강조**`·`*기울임*` 구문을 보정(`remarkKoreanEmphasis`)합니다.
- **콜아웃 블록 변환**: 인용문 첫 줄의 `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, `[!CAUTION]` 구문을 헤더와 본문이 분리된 콜아웃 UI로 변환합니다.
- **코드 구문 강조**: `shiki`를 사용해 사전 로드된 22개 언어 코드 블록을 현재 테마에 맞춰 하이라이팅하고 코드 복사 버튼을 제공합니다.
- **Mermaid 다이어그램**: `mermaid` 코드 블록을 SVG로 렌더링하며, 클릭 시 확대·축소(`20%`~`800%`), 마우스 휠 커서 기준 줌, 드래그 이동, 화면 맞춤을 지원하는 전용 모달을 엽니다.
- **테마 및 타이포그래피**: 5종 테마(`light`, `sepia`, `dark`, `nord`, `forest`), 4종 본문 너비(`768px`, `1024px`, `1360px`, `100%`), UI·본문 개별 글꼴 프리셋(내장 Pretendard 포함) 및 사용자 지정 폰트, 본문 글자 크기(`13px`~`20px`) 설정을 지원합니다.

### 2. 다중 문서 탭 및 원문 편집
- **탭 상태 관리**: 복수 문서를 탭으로 열고 드래그 앤 드롭으로 순서를 변경하며, 탭 전환 시 개별 스크롤 위치와 편집 상태를 유지합니다. 미저장 탭(`isDirty`)을 닫을 때 저장 확인 대화상자를 표시합니다.
- **보기 모드 전환**: 렌더링 뷰어(`viewer`), 좌우 분할(`split`), 원문 편집(`editor`) 모드를 전환할 수 있으며, 편집기 컴포넌트(`MarkdownEditor`)는 `React.lazy`로 지연 로드되는 CodeMirror 6 기반으로 동작합니다.
- **줄바꿈 보존 및 외부 충돌 감지**: 저장 시 원본 문서의 개행 방식(`CRLF` 또는 `LF`)을 유지하며, 편집 중인 파일이 외부 프로그램에서 변경되면 상단 배너를 통해 디스크 재로드 또는 현재 편집본 유지를 선택할 수 있습니다.

### 3. 워크스페이스 및 WSL 연동
- **로컬 및 WSL 폴더 연결**: 일반 로컬 폴더를 워크스페이스로 등록하며, Windows 환경에서는 `wsl.exe` 명령 출력을 파싱(UTF-16LE / UTF-8 판별 디코딩)하여 설치된 WSL 배포판 목록과 `$HOME` 경로를 조회하고 `\\wsl.localhost\<배포판>` 또는 `\\wsl$\<배포판>` UNC 경로를 연결할 수 있습니다(macOS에서는 WSL 전용 메뉴가 비표시됨).
- **파일 트리 조작**: 워크스페이스 내부 `.md`, `.markdown` 파일 및 하위 폴더의 생성, 이름 변경, 드래그 앤 드롭 이동, 시스템 탐색기 표시, 휴지통 이동을 지원합니다. 단, WSL UNC 경로 워크스페이스에서는 파일·폴더 삭제 요청을 차단합니다.
- **실시간 감시 및 증분 색인**: `chokidar`로 파일 추가·변경·삭제를 감시합니다(WSL 경로는 폴링 주기 `1800ms`, 최대 깊이 `12` 적용). 실행 시 SQLite 캐시로 파일 트리를 먼저 구성한 뒤, 백그라운드에서 `mtimeMs`와 `sizeBytes`가 변경된 파일만 비동기 색인합니다.

### 4. 로컬 카탈로그 검색·분류·책갈피
- **원본 무변경 메타데이터 관리**: `gray-matter`로 YAML Frontmatter(`title`, `category`/`categories`, `tags`/`tag`)를 읽기 전용으로 추출하고, 사용자가 앱에서 추가한 계층형 카테고리·태그·즐겨찾기 정보는 원본 파일을 수정하지 않고 로컬 SQLite(`sql.js`)에 병합 저장합니다.
- **외부 이동 문서 재연결**: 동일 워크스페이스 내에서 파일이 외부에서 이동되어 기존 경로가 사라진 경우, 본문 SHA-256 해시가 일치하는 기존 레코드에 새 경로를 연결해 분류·책갈피 정보를 유지합니다.
- **통합 검색**: 제목, 상대 경로, 태그, 본문 평문을 대상으로 키워드 검색 및 카테고리·태그·즐겨찾기 필터링을 수행하며 검색어 주변 문맥 스니펫을 반환합니다.
- **위치 책갈피**: 본문 텍스트 드래그 또는 현재 스크롤 위치에서 메모·태그·색상을 포함한 책갈피를 생성합니다. 이동 시 인용구 텍스트 매칭, 헤딩 ID, 헤딩 텍스트, 스크롤 비율 순서로 목표 위치를 탐색합니다.

### 5. PDF 및 DOCX 내보내기
- **내보내기 모드**:
  - `single`: 현재 활성 문서 1건을 지정한 파일로 저장
  - `batch`: 사이드바에서 체크박스로 선택한 복수 문서를 지정한 폴더 아래 개별 파일로 일괄 생성(파일명 중복 시 번호 접미사 부여)
  - `merge`: 선택한 복수 문서를 페이지 구분과 병합 제목이 포함된 단일 파일로 결합
- **페이지 설정 및 작업 제어**: 용지 크기(`A4` / `Letter`), 용지 방향(`portrait` / `landscape`), 여백(`5mm`~`40mm`), 상단 목차 포함 여부, 머리글·바닥글 표시 여부를 지정할 수 있으며 `AbortController`를 통해 실행 중인 내보내기 작업을 취소할 수 있습니다.

### 6. 선택 텍스트 연동 및 Gemini AI 도우미
- **드래그 액션 팝오버**: 뷰어 본문에서 2자 이상 텍스트를 선택하면 위치 책갈피 추가, 기본 브라우저 Google 검색, Gemini AI 질의 창 호출 버튼을 표시합니다.
- **목적별 질의 및 본문 반영**: `@google/genai` SDK를 통해 대체용 수정안(`replace`), 문단 하단 부연 설명(`annotate`), 자유 질문(`general`) 모드로 질의할 수 있습니다. 응답 텍스트는 인라인 서식 기호·공백 정규화 인덱스 매핑(`textApply.ts`)을 거쳐 활성 문서의 선택 구간을 대체하거나 해당 문단(표 내부 선택 시 표 마지막 행) 아래에 `> [!NOTE] 부연 설명` 콜아웃 블록으로 삽입됩니다.

---

## PDF / DOCX 변환 파이프라인 비교

| 구분 | PDF 내보내기 (`pdfExporter.ts`, `printTemplate.ts`) | DOCX 내보내기 (`docxExporter.ts`) |
| --- | --- | --- |
| 변환 엔진 | 비표시 `BrowserWindow` 로드 후 `webContents.printToPDF` 호출 | `remark-parse` + `remark-gfm` MDAST 순회 후 `docx` 패키지로 바이너리 생성 |
| 수식 (`$...$`, `$$...$$`) | `remark-math` + `rehype-katex` + 로컬 폰트 경로가 주입된 `katex.min.css`로 수식 렌더링 | 별도 수식 조판 없이 텍스트 노드로 출력 |
| Mermaid 코드 블록 | 인쇄 템플릿 내부에서 `mermaid.min.js`로 SVG 변환 완료(`window.__MD_EXPORT_READY__`) 대기 후 출력 | 일반 코드 블록(`[코드: mermaid]`) 형태로 출력 |
| 로컬 이미지 | 워크스페이스 하위 경로 검증 후 Base64 Data URL로 HTML에 인라인 삽입 | 워크스페이스 하위 경로 검증 후 `png`/`jpg`/`gif`/`bmp` 파일을 읽어 최대 너비 `560px` 비율로 `ImageRun` 삽입 |
| 목차 및 머리글·바닥글 | H1~H4 추출 HTML 목차, Chromium 인쇄 템플릿 기반 문서 제목·날짜·페이지 번호 표시 | H1~H3 추출 단락 목차 및 `PageBreak`, Word 기본 `Header`·`Footer`(`PageNumber.CURRENT / TOTAL_PAGES`) 삽입 (OS별 기본 서체 `Apple SD Gothic Neo`/`Menlo` 또는 `Malgun Gothic`/`Consolas` 적용) |

---

## 프로세스 및 디렉터리 구조

```mermaid
flowchart LR
  subgraph Renderer["Renderer Process (React + Zustand)"]
    UI["Viewer / CodeMirror Editor / Panels"]
    Store["useAppStore & tabState"]
  end

  subgraph Preload["Preload Script (Isolated Context)"]
    Bridge["window.mdApi (contextBridge)"]
  end

  subgraph Main["Main Process (Electron Node.js)"]
    IPC["ipcHandlers"]
    WS["WorkspaceService & FileWatcher"]
    DB["CatalogStore (sql.js SQLite)"]
    EXP["ExportOrchestrator (PDF / DOCX)"]
    AI["SettingsService (safeStorage) & GeminiService"]
    WSL["WslService (wsl.exe / UNC)"]
    PROTO["md-asset:// Protocol Handler"]
  end

  UI --> Store
  Store <-->|"IPC invoke / event"| Bridge
  Bridge <--> IPC
  IPC --> WS
  IPC --> DB
  IPC --> EXP
  IPC --> AI
  IPC --> WSL
  UI -->|"로컬 이미지 요청"| PROTO
  PROTO --> WS
```

```text
markdown-shelf/
├── build/                        # electron-builder 패키징 리소스 (icon.icns, icon.ico, icon.png, splash.bmp)
├── scripts/
│   ├── generate-icon.mjs         # 멀티 해상도 ICNS·ICO, 512px PNG, 스플래시 BMP 생성 스크립트
│   └── after-pack.cjs            # Windows 패키징 시 실행파일 PE 리소스에 아이콘·버전 정보 주입
├── src/
│   ├── main/                     # Electron Main 프로세스
│   │   ├── index.ts              # 앱 생명주기, 단일 인스턴스 잠금, 스플래시 창, md-asset 프로토콜 등록
│   │   ├── ipcHandlers.ts        # IPC 채널 핸들러 바인딩
│   │   ├── splashWindow.ts       # 초기화 상태 표시용 프레임리스 스플래시 창
│   │   ├── exporters/            # PDF/DOCX 변환기 및 비동기 작업 오케스트레이터
│   │   └── services/             # 카탈로그 DB, 워크스페이스, 파일 감시, Frontmatter, WSL, 설정, Gemini 연동
│   ├── preload/                  # contextBridge 기반 window.mdApi 노출 및 타입 선언
│   ├── renderer/                 # React UI 레이어
│   │   ├── components/           # 뷰어, 편집기, 탭 바, 사이드바, 우측 패널, 플로팅 툴바, 모달 컴포넌트
│   │   ├── lib/                  # Markdown 렌더링 파이프라인, 테마, 폰트, 원문 텍스트 치환·첨부 유틸리티
│   │   ├── store/                # Zustand 전역 상태 및 탭 컬렉션 순수 상태 함수
│   │   └── styles/               # Tailwind CSS 및 내장 Pretendard 스타일시트
│   └── shared/                   # 프로세스 간 공유 타입, IPC 계약, 경로 검증(pathGuard), WSL 경로, remark 플러그인
├── tests/                        # Vitest 단위 테스트 스위트 (14개 파일)
├── electron.vite.config.ts       # Main / Preload / Renderer 번들링 설정
├── electron-builder.yml          # macOS(DMG/ZIP) 및 Windows(Portable/NSIS) 빌드 설정
└── vitest.config.ts              # 테스트 환경 설정
```

---

## 보안 경계 및 데이터 저장 구조

- **렌더러 샌드박스 격리**: 모든 `BrowserWindow`는 `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` 옵션으로 생성되며, 렌더러는 `src/shared/ipcContract.ts`에 정의된 `window.mdApi` 메서드만 호출할 수 있습니다.
- **워크스페이스 경로 제한 (`pathGuard.ts`)**: 파일 읽기·저장·생성·이동·삭제, 내보내기 대상 로드, `md-asset://` 커스텀 프로토콜을 통한 로컬 이미지 참조는 모두 등록된 워크스페이스 루트 하위 경로인지 검증(`isPathWithinAnyRoot`, `resolveSafeAssetPath`)한 뒤 실행됩니다. 외부 링크 열기는 `http://` 및 `https://` 스킴만 허용합니다.
- **API Key 암호화 보관 (`settingsService.ts`)**: Gemini API Key는 렌더러 `localStorage`에 저장되지 않으며, Main 프로세스에서 Electron `safeStorage`(macOS Keychain, Windows DPAPI 등 OS 보안 암호화 저장소)로 암호화한 문자열만 `settings.json`에 기록합니다. 렌더러에는 등록 여부와 마스킹된 문자열(`앞 4자...뒤 4자`)만 반환됩니다.
- **런타임 데이터 저장 경로 (`appDataPath.ts`)**:
  - **Portable 실행 모드** (`PORTABLE_EXECUTABLE_DIR` 환경변수 존재 시): `<실행파일 위치>/data/catalog.sqlite`, `<실행파일 위치>/data/settings.json`
  - **일반 실행 및 설치 모드**: Electron `app.getPath('userData')` 하위의 `catalog.sqlite`, `settings.json`
  - UI 레이아웃 설정(테마, 패널 폭·표시 여부, 글꼴 프리셋, 본문 크기, 플로팅 툴바 좌표)은 렌더러 `localStorage`에 저장됩니다.

---

## 기술 스택

| 분류 | 사용 패키지 |
| --- | --- |
| 코어 런타임 및 번들러 | Electron 33, electron-vite 2, Vite 5, electron-builder 25, TypeScript 5.7 |
| 프론트엔드 UI 및 상태 관리 | React 18, Zustand 5, Tailwind CSS 3, Lucide React, Pretendard |
| Markdown 파싱 및 뷰어 렌더링 | unified 11, remark-parse, remark-gfm, remark-math, remark-rehype, rehype-katex, rehype-sanitize, rehype-stringify, KaTeX 0.16, Shiki 1, Mermaid 11 |
| 원문 편집기 | CodeMirror 6 (`@codemirror/view`, `@codemirror/state`, `@codemirror/lang-markdown`, `@codemirror/theme-one-dark`) |
| 데이터 저장 및 파일 처리 | sql.js 1.12 (WASM SQLite), chokidar 3.6, gray-matter 4 |
| 문서 내보내기 및 외부 연동 | docx 9, image-size, `@google/genai` 3.8 |
| 코드 품질 및 테스트 | Vitest 2, ESLint 9, typescript-eslint 8 |

---

## 개발 및 빌드

### 사전 요구 사항
- Node.js 및 npm (`@types/node` `^22.10.2`, Electron `^33.3.1` 기준 구성)
- 플랫폼별 배포 패키지 생성 시 해당 OS 환경(`dist:mac`은 macOS, `dist:win`은 Windows x64 대상) 적용

### 설치 및 실행
```bash
# 의존성 설치
npm install

# 개발 모드 실행 (HMR 적용)
npm run dev
```

### 스크립트 목록

| 명령어 | 동작 설명 |
| --- | --- |
| `npm run dev` | `electron-vite dev`로 Main·Preload 빌드 및 Renderer 개발 서버 실행 |
| `npm run build` | `out/` 디렉터리에 프로덕션 번들 생성 |
| `npm run preview` | 빌드된 `out/` 산출물로 Electron 앱 미리보기 실행 |
| `npm run typecheck` | Node(`tsconfig.node.json`) 및 Web(`tsconfig.web.json`) TypeScript 타입 검사 |
| `npm run lint` | `src/` 및 `tests/` 대상 ESLint 정적 검사 |
| `npm test` | `tests/**/*.test.ts` 대상 Vitest 단위 테스트 실행 |
| `npm run generate:icon` | `build/icon.icns`, `build/icon.ico`, `build/icon.png`, `build/splash.bmp` 리소스 파일 재생성 |
| `npm run dist:mac` | 아이콘 생성 및 번들 빌드 후 `release/` 하위에 macOS `.dmg` 및 `.zip` 패키지 생성 |
| `npm run dist:win` | 아이콘 생성 및 번들 빌드 후 `release/` 하위에 Windows x64 Portable 실행파일과 NSIS 설치 파일 패키징 |

---

## 단축키

| 단축키 | 동작 |
| --- | --- |
| `Ctrl + S` (`Cmd + S`) | 현재 활성 문서 저장 |
| `Ctrl + E` (`Cmd + E`) | 뷰어 / 분할 편집 / 편집 모드 순환 전환 |
| `Ctrl + K` (`Cmd + K`) | 좌측 패널 열기 및 문서 검색창 포커스 |
| `Ctrl + B` (`Cmd + B`) | 좌측 탐색 패널 표시·숨김 토글 |
| `Ctrl + \` (`Cmd + \`) | 우측 목차·책갈피·분류 패널 표시·숨김 토글 |
| `Ctrl + W` (`Cmd + W`) | 현재 활성 문서 탭 닫기 |
| `Ctrl + Tab` / `Ctrl + Shift + Tab` | 다음 / 이전 문서 탭으로 전환 (macOS에서는 `Cmd + Shift + ]` / `Cmd + Shift + [` 함께 지원) |
| `Ctrl + 1` ~ `Ctrl + 9` | 1번째~9번째 문서 탭으로 즉시 이동 |
| `Ctrl + Enter` (`Cmd + Enter`) | Gemini AI 도우미 창에서 프롬프트 전송 |
| `+` / `-` / `0` / `Esc` | Mermaid 확대 보기 모달에서 확대 / 축소 / 100% 초기화 / 닫기 |

---

## 라이선스

MIT License
