# Markdown Shelf

[한국어](#한국어) | [English](#english)

---

## 한국어

Markdown Shelf는 Windows와 macOS에서 사용하는 데스크톱 Markdown 뷰어·편집기 및 문서 관리 프로그램입니다. 로컬 문서 폴더(Windows에서는 WSL 폴더 포함)를 연결해 여러 Markdown 문서를 탭으로 열어 읽고 편집하며, 원본 파일을 변경하지 않고 카테고리·태그·즐겨찾기·책갈피로 문서를 정리하고 PDF 또는 Word(`.docx`) 파일로 내보낼 수 있습니다.

### 주요 기능

- **Markdown 문서 열람**: 표, 체크리스트, 각주, 수식(`$...$`, `$$...$$`), 콜아웃 상자(`[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, `[!CAUTION]`), 코드 블록(언어별 색상 구분 및 복사 버튼), Mermaid 다이어그램(클릭 시 확대·축소·이동 창 열기)을 화면에 표시합니다.
- **읽기 화면 맞춤**: 5가지 색상 테마(라이트, 세피아, 다크, 노드, 포레스트), 4가지 본문 폭(`좁게`, `표준`, `넓게`, `전체 너비`), UI·본문 개별 글꼴 및 본문 글자 크기(`13px`~`20px`)를 설정할 수 있습니다.
- **다중 탭 및 편집**: 여러 문서를 동시에 탭으로 열어 순서 변경과 탭별 스크롤 위치 유지를 지원하며, **뷰어**, **분할 편집**, **편집** 모드를 오가며 문서를 수정·저장할 수 있습니다. 열려 있는 파일이 외부 프로그램에서 변경되면 다시 불러올지 여부를 선택할 수 있습니다.
- **폴더 연결 및 파일 관리**: 복수의 문서 폴더(Windows에서는 WSL 배포판 내부 폴더 포함)를 워크스페이스로 연결하고 앱 안에서 새 문서·폴더 생성, 이름 변경, 드래그 이동, 탐색기(Finder) 열기, 휴지통 이동을 수행합니다(WSL 폴더에서는 데이터 보호를 위해 파일·폴더 삭제가 제한됩니다).
- **통합 검색·분류·책갈피**: 문서 상단 Frontmatter의 제목·카테고리·태그를 자동으로 인식하며, 원본 파일을 건드리지 않고 앱 자체 카테고리·태그·즐겨찾기를 추가해 분류합니다. 제목·경로·태그·본문 키워드 검색과 함께, 본문 특정 구절이나 읽던 위치에 메모·색상·태그가 붙은 책갈피를 남겨 해당 지점으로 바로 이동할 수 있습니다.
- **PDF 및 Word(`.docx`) 내보내기**: 현재 문서 단일 저장, 선택한 여러 문서의 개별 파일 일괄 변환, 여러 문서를 1개 파일로 합쳐 저장하는 병합 내보내기를 지원합니다. 용지 크기(`A4` / `Letter`), 용지 방향(세로 / 가로), 여백(`5mm`~`40mm`), 상단 목차, 머리글·바닥글(페이지 번호) 포함 여부를 지정할 수 있습니다(수식 조판과 Mermaid 다이어그램 그래픽 출력은 PDF 내보내기에서 지원되며, Word 내보내기에서는 일반 텍스트와 코드 블록으로 저장됩니다).
- **선택 문구 도구 및 Gemini AI 도우미**: 본문에서 텍스트를 드래그하면 책갈피 추가, 기본 브라우저 Google 검색, Gemini AI 질문 창을 열 수 있습니다. 개인 Gemini API Key를 등록하면 문장 다듬기·번역 결과를 본문 선택 위치에 덮어쓰거나 해당 문단 아래에 부연 설명 상자로 덧붙일 수 있습니다.

### 설치 및 실행

#### 배포 파일 실행
- **macOS**: 배포된 `.dmg` 또는 `.zip` 압축 파일 안의 `Markdown Shelf.app`을 실행합니다.
- **Windows**: 설치 프로그램(`setup-x64.exe`)으로 설치하거나 무설치 실행파일(`portable-x64.exe`)을 실행합니다(Portable 버전은 실행파일 옆 `data` 폴더에 분류 정보와 설정을 보관합니다).

#### 소스 코드에서 실행 및 빌드
Node.js와 npm이 설치된 환경에서 아래 명령어로 실행하거나 배포 파일을 생성할 수 있습니다.

```bash
# 의존성 설치
npm install

# 개발 모드 실행
npm run dev

# 운영체제별 배포 패키지 생성 (release/ 폴더에 출력)
npm run dist:mac   # macOS (.dmg, .zip)
npm run dist:win   # Windows (Portable .exe, Setup .exe)
```

### 사용 방법

1. **문서 폴더 연결하기**
   - 초기 화면 또는 하단 플로팅 도구 모음의 **폴더 추가** 버튼을 눌러 Markdown 파일(`.md`, `.markdown`)이 들어 있는 폴더를 선택합니다(Windows에서는 **WSL 폴더 추가**를 통해 Linux 배포판 경로를 연결할 수 있습니다).
2. **문서 읽기 및 편집하기**
   - 좌측 패널의 파일 트리에서 문서를 클릭하면 상단 탭에 열립니다.
   - 하단 플로팅 도구 모음에서 **뷰어 / 분할 편집 / 편집** 모드를 선택하고, 본문 표시 너비와 색상 테마를 전환합니다.
   - 플로팅 도구 모음은 왼쪽 손잡이 아이콘을 드래그해 위치를 옮기거나(더블클릭 시 하단 중앙 복귀), 오른쪽 접기 버튼으로 최소화할 수 있습니다.
3. **목차 이동·분류·책갈피 활용하기**
   - 우측 패널의 **목차** 탭에서 각 절 제목을 눌러 본문 위치를 이동합니다.
   - 우측 패널의 **분류** 탭에서 즐겨찾기, 카테고리, 태그를 지정하고, 좌측 패널 상단의 **탐색 / 카테고리 / 태그 / 즐겨찾기** 탭 및 검색창으로 원하는 문서를 찾습니다.
   - 본문 문구를 마우스로 드래그한 뒤 **책갈피**를 누르거나, 우측 패널의 **책갈피** 탭에서 `+` 버튼을 눌러 현재 읽던 위치를 기록합니다. 저장된 책갈피 항목을 클릭하면 해당 문서의 위치로 이동합니다.
4. **PDF / Word(`.docx`)로 내보내기**
   - **단일 문서 내보내기**: 문서를 연 상태에서 하단 도구 모음의 **내보내기**를 누르고 출력 형식(`PDF` 또는 `Word`), 용지 크기, 방향, 여백, 목차·머리글 옵션을 선택한 뒤 저장 경로를 지정합니다.
   - **일괄 또는 병합 내보내기**: 좌측 목록에서 내보낼 문서 왼쪽의 체크박스를 2개 이상 선택한 뒤 **내보내기**를 누릅니다. 작업 범위에서 **선택 문서 일괄 개별 저장** 또는 **선택 문서 1개 파일로 병합**을 선택하여 변환합니다.
5. **글꼴 및 Gemini AI 설정하기 (선택)**
   - 하단 도구 모음의 톱니바퀴 버튼(**환경 설정**)에서 인터페이스 글꼴, 문서 본문 글꼴, 본문 글자 크기를 변경할 수 있습니다.
   - **Gemini AI** 항목에서 Google AI Studio API Key를 등록하고 사용할 모델을 선택한 뒤 **AI 설정 저장**을 누릅니다. 이후 뷰어 본문을 드래그해 **Gemini에게 묻기**를 누르면 문장 다듬기·번역·부연 설명 작성을 요청하고 결과를 활성 문서에 반영할 수 있습니다(반영 후 저장 단축키로 파일에 기록합니다).

### 단축키

| 단축키 | 동작 |
| --- | --- |
| `Ctrl + S` (`Cmd + S`) | 현재 활성 문서 저장 |
| `Ctrl + E` (`Cmd + E`) | 뷰어 / 분할 편집 / 편집 모드 순환 전환 |
| `Ctrl + K` (`Cmd + K`) | 좌측 패널 열기 및 문서 검색창 이동 |
| `Ctrl + B` (`Cmd + B`) | 좌측 탐색 패널 표시·숨김 전환 |
| `Ctrl + \` (`Cmd + \`) | 우측 목차·책갈피·분류 패널 표시·숨김 전환 |
| `Ctrl + W` (`Cmd + W`) | 현재 문서 탭 닫기 |
| `Ctrl + Tab` / `Ctrl + Shift + Tab` | 다음 / 이전 문서 탭 전환 (macOS에서는 `Cmd + Shift + ]` / `Cmd + Shift + [` 함께 지원) |
| `Ctrl + 1` ~ `Ctrl + 9` (`Cmd + 1` ~ `9`) | 1번째~9번째 문서 탭으로 이동 |
| `Ctrl + Enter` (`Cmd + Enter`) | Gemini AI 창에서 질문 전송 |
| `+` / `-` / `0` / `Esc` | Mermaid 다이어그램 확대 창에서 확대 / 축소 / 100% 크기 / 닫기 |

### 라이선스

이 프로젝트는 [MIT License](./LICENSE)에 따라 배포됩니다.

---

## English

Markdown Shelf is a desktop Markdown viewer, editor, and document organizer for Windows and macOS. Connect your local document folders (including WSL folders on Windows) to open and edit multiple Markdown files in tabs, organize documents with categories, tags, favorites, and bookmarks without modifying your original files, and export documents to PDF or Word (`.docx`).

### Features

- **Markdown Viewing**: Displays tables, task lists, footnotes, math expressions (`$...$`, `$$...$$`), callout boxes (`[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, `[!CAUTION]`), syntax-highlighted code blocks with copy buttons, and Mermaid diagrams (click any diagram to open a pan-and-zoom viewer).
- **Reading Customization**: Offers 5 color themes (`Light`, `Sepia`, `Dark`, `Nord`, `Forest`), 4 content width options (`Narrow`, `Standard`, `Wide`, `Full`), separate font settings for the app interface and document body, and adjustable body font size (`13px`–`20px`).
- **Multi-Tab Reading and Editing**: Open multiple documents in draggable tabs while keeping separate scroll positions per tab. Switch between **Viewer**, **Split**, and **Editor** modes to write and save changes, with reload prompts when an open file is modified by another program.
- **Workspace Folders and File Management**: Connect multiple local folders (and WSL distribution folders on Windows) as workspaces to create, rename, drag-to-move, reveal in Finder/Explorer, or move `.md` / `.markdown` files and folders to the trash (file and folder deletion is disabled on WSL folders to prevent accidental data loss).
- **Search, Classification, and Bookmarks**: Reads document titles, categories, and tags from YAML Frontmatter, and lets you assign app-managed categories, custom tags, and favorites without altering source files. Search across titles, paths, tags, and body text, or save position bookmarks with notes, colors, and tags to jump back to specific passages.
- **PDF and Word (`.docx`) Export**: Export the current document, batch-convert multiple selected documents into separate files, or merge multiple documents into a single file. Customize page size (`A4` / `Letter`), orientation (`Portrait` / `Landscape`), margins (`5mm`–`40mm`), table of contents, and headers/footers with page numbers (typeset math equations and rendered Mermaid diagrams are included in PDF exports, while Word exports save them as plain text and code blocks).
- **Selection Tools and Gemini AI Assistant**: Select text in the viewer to save a bookmark, search Google in your default browser, or open the Gemini AI window. After registering your own Gemini API Key in Settings, you can request rewrites, translations, or explanations and insert them into the document as a replacement or a note box below the paragraph.

### Installation and Running

#### Running Packaged Releases
- **macOS**: Open `Markdown Shelf.app` from the `.dmg` disk image or `.zip` archive.
- **Windows**: Install via the setup installer (`setup-x64.exe`) or run the standalone executable (`portable-x64.exe`, which stores catalog data and settings in a `data` folder next to the executable).

#### Running and Building from Source
With Node.js and npm installed, run the following commands:

```bash
# Install dependencies
npm install

# Launch in development mode
npm run dev

# Build distributable packages (output to release/)
npm run dist:mac   # macOS (.dmg, .zip)
npm run dist:win   # Windows (Portable .exe, Setup .exe)
```

### How to Use

1. **Connect a Document Folder**
   - Click **Add Folder** on the welcome screen or on the floating bottom toolbar to select a local folder containing `.md` or `.markdown` files (on Windows, you can also select **Add WSL Folder** to browse Linux distributions).
2. **Read and Edit Documents**
   - Click any file in the left sidebar tree to open it in a tab.
   - Use the floating toolbar to switch between **Viewer / Split / Editor** modes and adjust content width or color theme.
   - Drag the handle on the left side of the floating toolbar to reposition it (double-click the handle to reset its position), or click the minimize button on the right to collapse it.
3. **Navigate Headings, Organize, and Bookmark**
   - Open the **TOC** tab in the right panel and click any heading to scroll to that section.
   - Open the **Classify** tab in the right panel to mark favorites or assign categories and tags, then filter or search documents from the left sidebar tabs (**Explorer / Categories / Tags / Favorites**).
   - Select text in the document and click **Bookmark** (or click `+` in the right panel's **Bookmarks** tab) to save the current reading spot with a note and tags. Click any saved bookmark to jump back to that passage.
4. **Export to PDF or Word (`.docx`)**
   - **Single Document**: Open the document, click **Export** on the floating toolbar, choose the format (`PDF` or `Word`), configure page size, orientation, margins, TOC, and header/footer options, and pick a destination file.
   - **Batch or Merged Export**: Check the boxes next to two or more documents in the left sidebar, click **Export**, and choose either **Batch Export** (individual files in a target folder) or **Merge Export** (combined into one file).
5. **Configure Fonts and Gemini AI (Optional)**
   - Click the gear icon (**Settings**) on the floating toolbar to change UI/document fonts and body font size.
   - Under the **Gemini AI** section in Settings, enter your Google AI Studio API Key, select a model, and save. You can then highlight text in the viewer and click **Ask Gemini** to refine sentences, translate text, or append explanatory notes to the document (press the save shortcut afterward to write changes to disk).

### Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl + S` (`Cmd + S`) | Save active document |
| `Ctrl + E` (`Cmd + E`) | Cycle through Viewer / Split / Editor modes |
| `Ctrl + K` (`Cmd + K`) | Open left sidebar and focus the search input |
| `Ctrl + B` (`Cmd + B`) | Show or hide the left sidebar |
| `Ctrl + \` (`Cmd + \`) | Show or hide the right panel (TOC / Bookmarks / Classification) |
| `Ctrl + W` (`Cmd + W`) | Close active document tab |
| `Ctrl + Tab` / `Ctrl + Shift + Tab` | Switch to next / previous tab (`Cmd + Shift + ]` / `Cmd + Shift + [` also supported on macOS) |
| `Ctrl + 1` – `Ctrl + 9` (`Cmd + 1` – `9`) | Jump to tab 1–9 |
| `Ctrl + Enter` (`Cmd + Enter`) | Send prompt in the Gemini AI window |
| `+` / `-` / `0` / `Esc` | Zoom in / Zoom out / Reset to 100% / Close in the Mermaid diagram modal |

### License

This project is distributed under the [MIT License](./LICENSE).
