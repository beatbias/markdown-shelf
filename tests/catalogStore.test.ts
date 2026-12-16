import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CatalogStore } from '../src/main/services/catalogStore';

describe('CatalogStore', () => {
  let tempDir: string;
  let store: CatalogStore;

  beforeEach(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'markdown-shelf-catalog-'));
    store = new CatalogStore(path.join(tempDir, 'catalog.sqlite'));
    await store.init();
  });

  afterEach(() => {
    store.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('워크스페이스, 문서, 카테고리, 태그, 즐겨찾기, 복합 검색을 영속화한다', async () => {
    const wsRoot = path.join(tempDir, 'docs');
    fs.mkdirSync(wsRoot, { recursive: true });
    const ws = store.addWorkspace(wsRoot, '테스트 문서함');

    const fileA = path.join(wsRoot, 'guide.md');
    const contentA = '---\ntags: [guide, onboarding]\ncategory: 매뉴얼\n---\n# 시작 가이드\n설치 방법 안내';
    fs.writeFileSync(fileA, contentA, 'utf8');

    const metaA = store.upsertDocument(ws.id, wsRoot, fileA, contentA, Date.now(), contentA.length);
    expect(metaA.title).toBe('시작 가이드');
    expect(metaA.tags).toEqual(['guide', 'onboarding']);
    expect(metaA.categoryId).not.toBeNull();

    // 앱 DB 전용 커스텀 태그 추가 및 즐겨찾기 토글
    const updatedMeta = store.setDocumentTags(metaA.documentId, ['guide', 'onboarding', '중요']);
    expect(updatedMeta.tags).toContain('중요');
    expect(updatedMeta.frontmatterTags).toEqual(['guide', 'onboarding']);

    const favMeta = store.toggleFavorite(metaA.documentId);
    expect(favMeta.isFavorite).toBe(true);

    // 검색 확인 (SearchResponse 및 페이지네이션)
    const byQuery = store.searchDocuments({ query: '설치 방법' });
    expect(byQuery.totalCount).toBe(1);
    expect(byQuery.items).toHaveLength(1);
    expect(byQuery.hasMore).toBe(false);
    expect(byQuery.items[0].documentId).toBe(metaA.documentId);

    const byTag = store.searchDocuments({ tag: '중요', favoritesOnly: true });
    expect(byTag.totalCount).toBe(1);
    expect(byTag.items).toHaveLength(1);

    // 대량 페이지네이션 및 캐시 트리 조립 검증
    for (let i = 0; i < 5; i += 1) {
      const extraPath = path.join(wsRoot, 'nested', `doc-${i}.md`);
      const extraBody = `# 문서 ${i}\n공통키워드 본문`;
      store.upsertDocument(ws.id, wsRoot, extraPath, extraBody, Date.now() + i, extraBody.length, false);
    }
    store.flush();

    const page1 = store.searchDocuments({ query: '공통키워드', limit: 2, offset: 0 });
    expect(page1.totalCount).toBe(5);
    expect(page1.items).toHaveLength(2);
    expect(page1.hasMore).toBe(true);

    const page2 = store.searchDocuments({ query: '공통키워드', limit: 2, offset: 4 });
    expect(page2.items).toHaveLength(1);
    expect(page2.hasMore).toBe(false);

    const cachedTree = store.buildTreeFromCache(ws.id, wsRoot);
    expect(cachedTree.some((node) => node.kind === 'directory' && node.name === 'nested')).toBe(
      true
    );

    // 디스크 영속화 후 재로드 검증
    store.close();
    const reopened = new CatalogStore(path.join(tempDir, 'catalog.sqlite'));
    await reopened.init();
    expect(reopened.listWorkspaces()).toHaveLength(1);
    const loaded = reopened.getDocumentByPath(fileA);
    expect(loaded?.isFavorite).toBe(true);
    expect(loaded?.tags).toContain('중요');

    // 문서 위치 책갈피 생성·조회·수정·삭제 검증
    const bm = reopened.createBookmark({
      documentId: metaA.documentId,
      quoteText: '설치 방법 안내',
      headingId: 'md-heading-1',
      headingText: '시작 가이드',
      scrollRatio: 0.25,
      note: '핵심 설치 절차',
      tags: ['설치', '필독'],
      color: '#f59e0b'
    });
    expect(reopened.listBookmarks(metaA.documentId)).toHaveLength(1);
    const updatedBm = reopened.updateBookmark({
      id: bm.id,
      note: '수정된 메모',
      tags: ['검토']
    });
    expect(updatedBm.note).toBe('수정된 메모');
    expect(updatedBm.tags).toEqual(['검토']);
    reopened.deleteBookmark(bm.id);
    expect(reopened.listBookmarks(metaA.documentId)).toHaveLength(0);

    store = reopened;
  });
});
