import { describe, expect, it } from 'vitest';
import type { DocumentContent } from '@shared/types';
import {
  isContentModified,
  removeOtherTabs,
  removeTab,
  removeTabsByPathPrefix,
  removeTabsByWorkspace,
  renameTabPaths,
  reorderTabs,
  restoreOriginalLineEndings,
  toTabId,
  upsertTab,
  type DocumentTab
} from '../src/renderer/store/tabState';

function makeDoc(filePath: string, title: string, workspaceId = 'ws-1', raw = '# body'): DocumentContent {
  return {
    filePath,
    workspaceId,
    rawContent: raw,
    bodyContent: raw,
    frontmatter: {},
    mtimeMs: 1000,
    metadata: {
      documentId: `id-${title}`,
      workspaceId,
      filePath,
      relativePath: title + '.md',
      title,
      categoryId: null,
      isFavorite: false,
      tags: [],
      frontmatterTags: [],
      frontmatterCategory: null,
      mtimeMs: 1000,
      sizeBytes: raw.length
    }
  };
}

describe('tabState', () => {
  it('동일 파일 중복 열기를 방지하고 미저장(isDirty) 편집 내용을 보존한다', () => {
    const docA = makeDoc('C:\\docs\\a.md', 'A', 'ws-1', '# A');
    const step1 = upsertTab([], docA);
    expect(step1.tabs).toHaveLength(1);
    expect(step1.activeTabId).toBe(toTabId('C:\\docs\\a.md'));

    // 미저장 편집 상태 시뮬레이션
    const dirtyTabs: DocumentTab[] = [
      { ...step1.tabs[0], editorContent: '# A 수정본', isDirty: true }
    ];

    // Windows 대소문자 다른 동일 경로로 재열기 시 중복 생성 금지 및 편집본 보존
    const step2 = upsertTab(dirtyTabs, makeDoc('c:/docs/A.md', 'A', 'ws-1', '# A'));
    expect(step2.tabs).toHaveLength(1);
    expect(step2.tabs[0].editorContent).toBe('# A 수정본');
    expect(step2.tabs[0].isDirty).toBe(true);
  });

  it('탭 닫기 시 인접 탭을 선택하고 순서 변경 및 다른 탭 닫기를 처리한다', () => {
    let state = upsertTab([], makeDoc('C:\\docs\\1.md', '1'));
    state = upsertTab(state.tabs, makeDoc('C:\\docs\\2.md', '2'));
    state = upsertTab(state.tabs, makeDoc('C:\\docs\\3.md', '3'));
    expect(state.tabs).toHaveLength(3);
    expect(state.activeTabId).toBe(toTabId('C:\\docs\\3.md'));

    // 마지막 활성 탭(3)을 닫으면 좌측(2) 선택
    const afterClose3 = removeTab(state.tabs, state.activeTabId, toTabId('C:\\docs\\3.md'));
    expect(afterClose3.tabs).toHaveLength(2);
    expect(afterClose3.activeTabId).toBe(toTabId('C:\\docs\\2.md'));

    // 순서 변경 (0 <-> 1)
    const reordered = reorderTabs(afterClose3.tabs, 0, 1);
    expect(reordered.map((t) => t.document.metadata.title)).toEqual(['2', '1']);

    // 다른 탭 모두 닫기
    const onlyOne = removeOtherTabs(reordered, toTabId('C:\\docs\\1.md'));
    expect(onlyOne.tabs).toHaveLength(1);
    expect(onlyOne.activeTabId).toBe(toTabId('C:\\docs\\1.md'));
  });

  it('폴더 이름 변경·이동, 삭제, 워크스페이스 제거 시 열린 탭들을 동기화한다', () => {
    let state = upsertTab([], makeDoc('C:\\docs\\sub\\a.md', 'a', 'ws-1'));
    state = upsertTab(state.tabs, makeDoc('C:\\docs\\sub\\b.md', 'b', 'ws-1'));
    state = upsertTab(state.tabs, makeDoc('D:\\other\\c.md', 'c', 'ws-2'));

    const renamed = renameTabPaths(state.tabs, state.activeTabId, 'C:\\docs\\sub', 'C:\\docs\\renamed');
    expect(renamed.tabs[0].filePath).toBe('C:\\docs\\renamed\\a.md');
    expect(renamed.tabs[1].filePath).toBe('C:\\docs\\renamed\\b.md');

    const afterDeleteSub = removeTabsByPathPrefix(
      renamed.tabs,
      renamed.activeTabId,
      'C:\\docs\\renamed'
    );
    expect(afterDeleteSub.tabs).toHaveLength(1);
    expect(afterDeleteSub.tabs[0].workspaceId).toBe('ws-2');

    const afterRemoveWs = removeTabsByWorkspace(
      afterDeleteSub.tabs,
      afterDeleteSub.activeTabId,
      'ws-2'
    );
    expect(afterRemoveWs.tabs).toHaveLength(0);
    expect(afterRemoveWs.activeTabId).toBeNull();
  });

  it('미저장 탭을 닫고 동일 파일을 다시 열면 새 instanceId와 원본 내용으로 초기화되며 CRLF 오탐이 없다', () => {
    const docCrlf = makeDoc('C:\\docs\\crlf.md', 'CRLF', 'ws-1', '# 제목\r\n원본 본문\r\n');
    const opened1 = upsertTab([], docCrlf);
    const firstInstanceId = opened1.tabs[0].instanceId;

    // CRLF vs LF 차이만으로는 수정됨(isDirty)으로 판정하지 않아야 한다
    expect(isContentModified('# 제목\n원본 본문\n', docCrlf.rawContent)).toBe(false);
    expect(isContentModified('# 제목\n수정 본문\n', docCrlf.rawContent)).toBe(true);
    expect(restoreOriginalLineEndings('# 제목\n수정 본문\n', docCrlf.rawContent)).toBe(
      '# 제목\r\n수정 본문\r\n'
    );

    // 미저장 편집 후 저장하지 않고 탭 닫기
    const dirtyTabs: DocumentTab[] = [
      { ...opened1.tabs[0], editorContent: '# 제목\n수정 본문\n', isDirty: true }
    ];
    const closed = removeTab(dirtyTabs, opened1.activeTabId, opened1.tabs[0].id);
    expect(closed.tabs).toHaveLength(0);

    // 같은 파일 재오픈 시 원본 복원 및 고유 instanceId 신규 발급
    const reopened = upsertTab(closed.tabs, docCrlf);
    expect(reopened.tabs).toHaveLength(1);
    expect(reopened.tabs[0].editorContent).toBe(docCrlf.rawContent);
    expect(reopened.tabs[0].isDirty).toBe(false);
    expect(reopened.tabs[0].instanceId).not.toBe(firstInstanceId);
  });

  it('macOS/POSIX 절대 경로에서 이름 변경·이동 및 하위 경로 닫기 시 슬래시(/) 구분자를 보존한다', () => {
    let state = upsertTab([], makeDoc('/Users/dev/vault/guides/intro.md', 'intro', 'ws-mac'));
    state = upsertTab(state.tabs, makeDoc('/Users/dev/vault/guides/setup.md', 'setup', 'ws-mac'));
    state = upsertTab(state.tabs, makeDoc('/Users/dev/other/keep.md', 'keep', 'ws-mac-2'));

    const renamed = renameTabPaths(
      state.tabs,
      state.activeTabId,
      '/Users/dev/vault/guides',
      '/Users/dev/vault/handbook'
    );
    expect(renamed.tabs[0].filePath).toBe('/Users/dev/vault/handbook/intro.md');
    expect(renamed.tabs[1].filePath).toBe('/Users/dev/vault/handbook/setup.md');
    expect(renamed.tabs[0].filePath).not.toContain('\\');

    const singleRenamed = renameTabPaths(
      renamed.tabs,
      renamed.tabs[0].id,
      '/Users/dev/vault/handbook/intro.md',
      '/Users/dev/vault/handbook/overview.md'
    );
    expect(singleRenamed.tabs[0].filePath).toBe('/Users/dev/vault/handbook/overview.md');
    expect(singleRenamed.activeTabId).toBe(toTabId('/Users/dev/vault/handbook/overview.md'));

    const afterRemoveDir = removeTabsByPathPrefix(
      singleRenamed.tabs,
      singleRenamed.activeTabId,
      '/Users/dev/vault/handbook'
    );
    expect(afterRemoveDir.tabs).toHaveLength(1);
    expect(afterRemoveDir.tabs[0].filePath).toBe('/Users/dev/other/keep.md');
  });
});
