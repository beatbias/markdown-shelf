---
trigger: model_decision
description: SQLite 카탈로그(CatalogStore), Frontmatter 메타데이터 파싱, 워크스페이스 스캔(WorkspaceService), 실시간 파일 감시(FileWatcherManager) 코드를 수정하거나 검토할 때 적용한다.
---

# 로컬 카탈로그 저장소 및 파일 색인 규칙

## 적용 대상 파일
- `src/main/services/catalogStore.ts`
- `src/main/services/frontmatterParser.ts`
- `src/main/services/workspaceService.ts`
- `src/main/services/fileWatcher.ts`
- `src/main/services/appDataPath.ts`

---

## 준수 항목

### 1. 원본 문서 비침습 메타데이터 원칙 (`frontmatterParser.ts`, `catalogStore.ts`)
- Markdown 원본의 YAML Frontmatter(`title`, `category`/`categories`, `tags`/`tag`)는 `parseMarkdownMetadata`에서 읽기 전용으로만 추출한다. 잘못된 YAML 구문이 있어도 예외를 전파하지 않고 본문 전체를 원문으로 폴백한다.
- 문서 제목 우선순위는 `frontmatter.title` → 코드 펜스 바깥 첫 번째 H1(`# `) → 확장자를 제외한 파일명 순서를 유지한다.
- 앱 UI에서 변경하는 카테고리(`documents.category_id`), 커스텀 태그(`document_tags`), 즐겨찾기(`documents.is_favorite`), 위치 책갈피(`bookmarks`)는 SQLite에만 저장한다. 문서 조회 시에는 `fm_tags_json`(Frontmatter 태그)과 `document_tags`(앱 전용 태그)를 중복 제거 후 한국어 로캘(`localeCompare(..., 'ko')`)로 병합 반환한다.

### 2. `sql.js` 쿼리 실행·캐시·원자적 영속화 (`catalogStore.ts`)
- 모든 SQL 조회·변경문은 파라미터 바인딩(`?`)을 사용하며, `db.prepare`로 생성한 구문 객체는 `stmt.free()`를 호출해 WASM 힙 누수를 방지한다(내부 `queryAll` / `queryOne` 헬퍼 사용).
- 초기화 시 `PRAGMA foreign_keys = ON;`이 활성화된 스키마 제약을 유지한다.
- `documents`, `categories`, `tags`, `document_tags`, `workspaces` 테이블의 데이터가 변경되면 검색용 메모리 캐시(`this.invalidateIndexCache()`)를 즉시 무효화하고 `this.persist()`를 호출한다.
- 디렉터리 전체 스캔처럼 다수 문서를 연속 색인할 때는 `upsertDocument(..., shouldPersist = false)`로 호출하고 마지막에 `catalog.flush()`를 1회 호출하여 반복적인 전체 DB 직렬화(`db.export()`) 비용을 제거한다.
- 디스크 영속화(`persist`)는 `${dbPath}.tmp`에 먼저 기록한 뒤 `fs.renameSync`로 교체하며, Windows 파일 잠금(`EPERM` 등) 발생 시 `fs.copyFileSync` 후 임시 파일을 삭제하는 폴백 구조를 유지한다(`SettingsService.persist` 동일).
- 태그나 문서·워크스페이스 삭제 후에는 참조되지 않는 고아 태그를 `cleanupUnusedTags()`로 정리한다.

### 3. 경로 키 정규화 및 외부 이동 문서 재연결 (`catalogStore.ts`, `workspaceService.ts`)
- DB 내 워크스페이스 및 문서의 고유 경로 식별·조회는 원시 `file_path`가 아니라 `toComparablePath`로 생성한 `comparable_root` / `comparable_path` 컬럼을 기준으로 수행한다.
- 상대 경로(`rel_path`)는 OS와 무관하게 `toPosixRelativePath`를 사용해 `/` 구분자 형식으로 저장한다.
- 동일 워크스페이스에 신규 경로 파일이 감지되었을 때 `content_hash`(원문 SHA-256)가 일치하는 기존 레코드가 존재하고 그 기존 `file_path`가 디스크에 더 이상 존재하지 않으면(`!fs.existsSync`), 신규 레코드 삽입 대신 기존 레코드의 경로를 갱신하여 카테고리·태그·즐겨찾기·책갈피 연결을 보존한다.
- 앱 내부에서 폴더 이름 변경(`renameEntry`)이나 폴더 이동(`moveEntry`)을 수행할 때는 `updateDirectoryPrefix`로 하위 문서들의 경로를 일괄 갱신한다.
- 대소문자만 다른 파일명 변경(예: `readme.md` → `README.md`)은 macOS/Windows 대소문자 비구분 파일시스템에서 동일 inode(`stat.dev` 및 `stat.ino`)인지 확인하여 이름 변경을 허용한다.

### 4. 비동기 증분 스캔 및 파일 감시 (`workspaceService.ts`, `fileWatcher.ts`)
- `getWorkspaceTree`는 메모리 트리 캐시(`treeCache`) → SQLite 캐시 조립(`buildTreeFromCache` + 백그라운드 리프레시 예약) → 동기 디렉터리 스캔 순서로 조회하여 초기 화면 지연을 방지한다.
- 백그라운드 스캔(`refreshWorkspaceInBackground`)은 기존 DB의 `(mtimeMs, sizeBytes)` 지문(`getDocumentFingerprints`)과 일치하는 파일의 디스크 본문 읽기를 건너뛰며, 40개 파일 처리마다 `setImmediate`로 메인 스레드 이벤트 루프를 양보한다.
- 비동기 파일 I/O 직후에는 항상 `this.disposed || !this.catalog.isOpen()` 여부를 확인하여 앱 종료(`before-quit`) 중 닫힌 DB에 접근하지 않도록 방어한다.
- 디렉터리 순회 및 `chokidar` 감시 대상에서 `.`으로 시작하는 숨김 폴더와 `IGNORED_DIRS`(`.git`, `node_modules`, `dist`, `build`, `out` 등)를 제외하고 `.md` / `.markdown` 파일만 색인한다.
- WSL UNC 경로 워크스페이스 감시 시에는 `usePolling: true`, `interval: 1800`, `binaryInterval: 3000`, `depth: 12` 옵션을 적용하고 `watcher.on('error', ...)`에서 예외 전파를 막는다.

---

## 금지 항목

- 태그·카테고리·즐겨찾기·책갈피 메타데이터를 저장하기 위해 원본 `.md` 파일의 Frontmatter나 본문을 수정하지 않는다.
- SQL 쿼리 문자열에 변수 값을 템플릿 리터럴로 직접 연결하지 않는다.
- 문서 검색(`searchDocuments`)이나 태그 집계(`listTags`)에서 문서 수만큼 개별 SQL 쿼리를 반복 실행(N+1 조회)하지 않는다(`ensureIndexCache`의 일괄 적재 구조 유지).
- 다량 문서 스캔 루프 내부에서 매 건마다 `persist()`(`db.export()`)를 호출하지 않는다.
- `CatalogStore` 스키마 수정 시 기존 사용자 `catalog.sqlite` 파일이 열릴 때 호환성 없이 테이블을 삭제(`DROP TABLE`)하거나 기존 데이터를 유실시키지 않는다.
- 파일 생성·이름 변경·이동·삭제 후 `workspaceService.invalidateTreeCache(workspaceId)` 호출을 누락하지 않는다.
