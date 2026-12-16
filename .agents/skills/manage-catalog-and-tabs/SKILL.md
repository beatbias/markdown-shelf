---
name: manage-catalog-and-tabs
description: >-
  SQLite 카탈로그(CatalogStore) 스키마·색인·검색 쿼리를 변경하거나 다중 문서 탭 컬렉션(tabState, useAppStore)의 상태 전이·저장·외부 충돌 처리 로직을 수정할 때 사용한다.
---

# 카탈로그 저장소 및 다중 문서 탭 상태 변경 절차

문서 메타데이터 영속 계층(`CatalogStore`)과 렌더러 다중 탭 상태 계층(`tabState.ts` + `useAppStore.ts`)을 수정할 때 데이터 유실과 파생 상태 불일치를 막기 위한 절차다.

---

## Part A. `CatalogStore` 스키마·쿼리·색인 변경 절차

### 1. 원본 무변경 경계 확인
- 문서 파일(`.md`, `.markdown`)의 YAML Frontmatter는 `frontmatterParser.ts`에서 읽기 전용으로만 추출한다.
- 사용자가 앱에서 지정하는 카테고리, 커스텀 태그, 즐겨찾기, 책갈피 및 추가 메타데이터는 원본 파일을 수정하지 않고 `catalog.sqlite` 테이블에만 저장한다.

### 2. 하위 호환 스키마 변경 (`src/main/services/catalogStore.ts`)
- `ensureSchema()`의 `CREATE TABLE IF NOT EXISTS` 구문만 수정하면 기존 사용자의 `catalog.sqlite` 파일에는 신규 컬럼이 생성되지 않는다.
- 기존 테이블에 컬럼을 추가할 때는 `PRAGMA table_info(<table_name>)`으로 컬럼 존재 여부를 조회한 뒤 누락된 경우에만 `ALTER TABLE ... ADD COLUMN ... DEFAULT ...`를 실행하는 마이그레이션 단계를 `ensureSchema()` 끝에 추가한다.
- 외래 키 무결성을 위해 `PRAGMA foreign_keys = ON;`을 유지한다.

### 3. 쿼리 작성, 캐시 무효화 및 원자적 영속화
- 모든 조회는 `this.queryAll<RowType>(sql, params)` 또는 `this.queryOne<RowType>(sql, params)`를 사용하여 바인딩 파라미터(`?`) 적용과 `stmt.free()` 호출을 보장한다.
- 경로 비교나 조회 조건에는 원시 경로가 아닌 `toComparablePath(filePath)` 값을 `comparable_path` / `comparable_root` 컬럼과 매칭하고, 상대 경로는 `toPosixRelativePath`를 사용한다.
- 검색·목록 결과에 영향을 주는 쓰기 메서드(`upsertDocument`, `removeDocumentByPath`, `setDocumentCategory`, `setDocumentTags`, `toggleFavorite`, `deleteCategory`, `removeWorkspace` 등)에서는 다음 순서를 지킨다:
  1. DB 변경 실행 (태그 연결 해제 시 `this.cleanupUnusedTags()` 포함)
  2. `this.invalidateIndexCache()` 호출로 인메모리 검색 캐시(`cachedIndex`) 초기화
  3. 단건 작업은 `this.persist()` 호출, 다건 루프 색인은 `shouldPersist = false`로 누적 후 루프 밖에서 `catalog.flush()` 1회 호출

---

## Part B. 다중 문서 탭 상태(`tabState.ts`, `useAppStore.ts`) 변경 절차

### 1. 순수 상태 전이 함수 작성 (`src/renderer/store/tabState.ts`)
- 탭 컬렉션(`readonly DocumentTab[]`)과 `activeTabId`를 입력받아 새 배열과 새 활성 ID를 반환하는 불변 순수 함수로 먼저 구현한다.
- `tabState.ts`는 `tsconfig.node.json`에 포함되므로 `window`, `document`, `localStorage`, Zustand 스토어를 import하지 않는다.
- 탭 ID 생성 및 경로 접두사 매칭은 항상 `toTabId(filePath)`를 사용한다.
- 탭의 DOM/CodeMirror 인스턴스를 강제로 재마운트해야 하는 경우에만 새 `instanceId`를 부여하고, 단순 내용·경로 갱신 시에는 기존 `instanceId`와 `scrollTop`을 보존한다.

### 2. `useAppStore` 투영 동기화 및 줄바꿈 보존 (`src/renderer/store/useAppStore.ts`)
- 스토어 액션에서 탭 배열이나 활성 탭을 갱신할 때는 직접 `set({ tabs })`를 호출하지 않고 반드시 내부 `commitTabs(nextTabs, nextActiveId)`를 호출한다.
  - `commitTabs`는 `projectActiveTab`을 통해 `activeDocument`, `editorContent`, `isDirty`, `hasExternalConflict`를 동시 갱신하며 모든 탭이 닫히면 `tocHeadings: []`로 초기화한다.
- 문서 저장(`saveActiveDocument`, `confirmClosePendingTabs`) 시에는 `restoreOriginalLineEndings(tab.editorContent, tab.document.rawContent)`로 변환한 문자열을 `window.mdApi.saveDocument`에 전달한다.
- 탭 닫기 액션(`requestCloseTab`, `requestCloseOtherTabs`, `requestCloseAllTabs`)은 `isDirty === true`인 탭을 즉시 닫지 않고 `pendingCloseTabIds`에 등록하여 `UnsavedTabDialog` 확인을 거치게 한다.
- 외부 파일 변경(`handleExternalFileChanged`) 시 대상 탭이 `isDirty === true`이면 원문을 덮어쓰지 않고 `hasExternalConflict: true`로 전환하며, 외부 삭제·이동 시 열린 탭과 `selectedExportPaths`, `geminiWindow` 상태도 함께 정리한다.

---

## 검증 방법

1. `CatalogStore` 변경 시 `tests/catalogStore.test.ts`에서 임시 디렉터리 DB 생성 → 데이터 변경 → `store.close()` → 새 `CatalogStore` 인스턴스로 재오픈하여 디스크 영속성과 스키마 마이그레이션을 검증한다.
2. 탭 상태 변경 시 `tests/tabState.test.ts`에 Windows 경로(`C:\...`), POSIX 경로(`/Users/...`), WSL UNC 경로(`\\wsl.localhost\...`), `CRLF`/`LF` 보존, `isDirty` 보호 케이스를 추가한다.
3. 검증 커맨드 실행:
   ```bash
   npm run typecheck && npm run lint && npm test
   ```
