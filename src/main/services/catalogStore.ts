import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import type {
  Category,
  CreateBookmarkRequest,
  DocumentBookmark,
  DocumentMetadata,
  FileNode,
  SearchFilter,
  SearchResponse,
  SearchResultItem,
  TagSummary,
  UpdateBookmarkRequest,
  Workspace
} from '@shared/types';
import { normalizeAbsolutePath, toComparablePath, toPosixRelativePath } from '@shared/pathGuard';
import { parseMarkdownMetadata } from './frontmatterParser';

interface DocumentRow {
  id: string;
  workspace_id: string;
  rel_path: string;
  file_path: string;
  comparable_path: string;
  title: string;
  content_hash: string;
  plain_text: string;
  category_id: string | null;
  is_favorite: number;
  fm_tags_json: string;
  fm_category: string | null;
  mtime_ms: number;
  size_bytes: number;
}

export interface DocumentFingerprint {
  mtimeMs: number;
  sizeBytes: number;
}

interface IndexedDocEntry {
  documentId: string;
  workspaceId: string;
  filePath: string;
  relativePath: string;
  title: string;
  plainText: string;
  categoryId: string | null;
  isFavorite: boolean;
  tags: string[];
  mtimeMs: number;
  titleLower: string;
  relPathLower: string;
  plainTextLower: string;
  tagsLower: string[];
}

function resolveSqlWasmPath(): string {
  const candidates: string[] = [];

  if (typeof process.resourcesPath === 'string' && process.resourcesPath) {
    candidates.push(
      path.join(
        process.resourcesPath,
        'app.asar.unpacked',
        'node_modules',
        'sql.js',
        'dist',
        'sql-wasm.wasm'
      )
    );
  }

  candidates.push(
    path.resolve(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm')
  );

  try {
    candidates.push(require.resolve('sql.js/dist/sql-wasm.wasm'));
  } catch {
    // ESM/번들 컨텍스트에서 require.resolve가 불가할 수 있음
  }

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error('sql-wasm.wasm 파일을 찾을 수 없습니다.');
}

function parseJsonStringArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter((v): v is string => typeof v === 'string');
    }
    return [];
  } catch {
    return [];
  }
}

export class CatalogStore {
  private db: Database | null = null;
  private readonly dbPath: string;
  private cachedIndex: IndexedDocEntry[] | null = null;

  constructor(dbPath: string) {
    this.dbPath = path.resolve(dbPath);
  }

  private invalidateIndexCache(): void {
    this.cachedIndex = null;
  }

  async init(): Promise<void> {
    const wasmPath = resolveSqlWasmPath();
    const SQL = await initSqlJs({
      locateFile: () => wasmPath
    });

    if (fs.existsSync(this.dbPath)) {
      const fileBuffer = fs.readFileSync(this.dbPath);
      this.db = new SQL.Database(fileBuffer);
    } else {
      this.db = new SQL.Database();
    }

    this.ensureSchema();
    this.persist();
  }

  close(): void {
    if (this.db) {
      this.persist();
      this.db.close();
      this.db = null;
      this.cachedIndex = null;
    }
  }

  isOpen(): boolean {
    return this.db !== null;
  }

  private getDb(): Database {
    if (!this.db) {
      throw new Error('CatalogStore가 초기화되지 않았습니다.');
    }
    return this.db;
  }

  private ensureSchema(): void {
    const db = this.getDb();
    db.run(`
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS workspaces (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        root_path TEXT NOT NULL,
        comparable_root TEXT NOT NULL UNIQUE,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS categories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        parent_id TEXT,
        color TEXT NOT NULL DEFAULT '#3b82f6',
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        rel_path TEXT NOT NULL,
        file_path TEXT NOT NULL,
        comparable_path TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        content_hash TEXT NOT NULL,
        plain_text TEXT NOT NULL,
        category_id TEXT,
        is_favorite INTEGER NOT NULL DEFAULT 0,
        fm_tags_json TEXT NOT NULL DEFAULT '[]',
        fm_category TEXT,
        mtime_ms INTEGER NOT NULL,
        size_bytes INTEGER NOT NULL,
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
        FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS tags (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE
      );

      CREATE TABLE IF NOT EXISTS document_tags (
        document_id TEXT NOT NULL,
        tag_id TEXT NOT NULL,
        PRIMARY KEY (document_id, tag_id),
        FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE,
        FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS bookmarks (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL,
        quote_text TEXT NOT NULL,
        heading_id TEXT,
        heading_text TEXT,
        scroll_ratio REAL NOT NULL DEFAULT 0,
        note TEXT NOT NULL DEFAULT '',
        tags_json TEXT NOT NULL DEFAULT '[]',
        color TEXT NOT NULL DEFAULT '#f59e0b',
        created_at INTEGER NOT NULL,
        FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_documents_workspace ON documents(workspace_id);
      CREATE INDEX IF NOT EXISTS idx_documents_category ON documents(category_id);
      CREATE INDEX IF NOT EXISTS idx_documents_hash ON documents(content_hash);
      CREATE INDEX IF NOT EXISTS idx_bookmarks_document ON bookmarks(document_id);
    `);
  }

  private persist(): void {
    const db = this.getDb();
    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const data = db.export();
    const tmpPath = `${this.dbPath}.tmp`;
    fs.writeFileSync(tmpPath, Buffer.from(data));
    try {
      fs.renameSync(tmpPath, this.dbPath);
    } catch {
      // Windows 실시간 파일 검사기 등에 의한 일시적 rename EPERM 시 덮어쓰기 폴백
      fs.copyFileSync(tmpPath, this.dbPath);
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // 임시 파일 삭제 실패 무시
      }
    }
  }

  private queryAll<T>(sql: string, params: SqlValue[] = []): T[] {
    const db = this.getDb();
    const stmt = db.prepare(sql);
    stmt.bind(params);
    const rows: T[] = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject() as unknown as T);
    }
    stmt.free();
    return rows;
  }

  private queryOne<T>(sql: string, params: SqlValue[] = []): T | null {
    const rows = this.queryAll<T>(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  // -------------------- 워크스페이스 --------------------

  listWorkspaces(): Workspace[] {
    const rows = this.queryAll<{
      id: string;
      name: string;
      root_path: string;
      created_at: number;
    }>('SELECT id, name, root_path, created_at FROM workspaces ORDER BY created_at ASC');
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      rootPath: row.root_path,
      createdAt: row.created_at
    }));
  }

  getWorkspaceById(workspaceId: string): Workspace | null {
    const row = this.queryOne<{
      id: string;
      name: string;
      root_path: string;
      created_at: number;
    }>('SELECT id, name, root_path, created_at FROM workspaces WHERE id = ?', [workspaceId]);
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      name: row.name,
      rootPath: row.root_path,
      createdAt: row.created_at
    };
  }

  addWorkspace(rootPath: string, customName?: string): Workspace {
    const normalized = normalizeAbsolutePath(rootPath);
    const comparable = toComparablePath(normalized);

    const existing = this.queryOne<{
      id: string;
      name: string;
      root_path: string;
      created_at: number;
    }>('SELECT id, name, root_path, created_at FROM workspaces WHERE comparable_root = ?', [
      comparable
    ]);
    if (existing) {
      return {
        id: existing.id,
        name: existing.name,
        rootPath: existing.root_path,
        createdAt: existing.created_at
      };
    }

    const id = crypto.randomUUID();
    const name = customName?.trim() || path.basename(normalized) || normalized;
    const createdAt = Date.now();
    this.getDb().run(
      'INSERT INTO workspaces (id, name, root_path, comparable_root, created_at) VALUES (?, ?, ?, ?, ?)',
      [id, name, normalized, comparable, createdAt]
    );
    this.persist();
    return { id, name, rootPath: normalized, createdAt };
  }

  removeWorkspace(workspaceId: string): void {
    this.getDb().run('DELETE FROM workspaces WHERE id = ?', [workspaceId]);
    this.cleanupUnusedTags();
    this.invalidateIndexCache();
    this.persist();
  }

  // -------------------- 카테고리 --------------------

  listCategories(): Category[] {
    const rows = this.queryAll<{
      id: string;
      name: string;
      parent_id: string | null;
      color: string;
    }>('SELECT id, name, parent_id, color FROM categories ORDER BY name COLLATE NOCASE ASC');
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      parentId: row.parent_id,
      color: row.color
    }));
  }

  createCategory(name: string, parentId: string | null, color: string): Category {
    const trimmed = name.trim();
    if (!trimmed) {
      throw new Error('카테고리 이름은 비워둘 수 없습니다.');
    }
    const id = crypto.randomUUID();
    const safeColor = /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#3b82f6';
    this.getDb().run(
      'INSERT INTO categories (id, name, parent_id, color, created_at) VALUES (?, ?, ?, ?, ?)',
      [id, trimmed, parentId, safeColor, Date.now()]
    );
    this.persist();
    return { id, name: trimmed, parentId, color: safeColor };
  }

  updateCategory(id: string, name: string, color: string): Category {
    const trimmed = name.trim();
    if (!trimmed) {
      throw new Error('카테고리 이름은 비워둘 수 없습니다.');
    }
    const safeColor = /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#3b82f6';
    this.getDb().run('UPDATE categories SET name = ?, color = ? WHERE id = ?', [
      trimmed,
      safeColor,
      id
    ]);
    this.persist();
    const updated = this.queryOne<{
      id: string;
      name: string;
      parent_id: string | null;
      color: string;
    }>('SELECT id, name, parent_id, color FROM categories WHERE id = ?', [id]);
    if (!updated) {
      throw new Error('카테고리를 찾을 수 없습니다.');
    }
    return {
      id: updated.id,
      name: updated.name,
      parentId: updated.parent_id,
      color: updated.color
    };
  }

  deleteCategory(id: string): void {
    const db = this.getDb();
    db.run('UPDATE categories SET parent_id = NULL WHERE parent_id = ?', [id]);
    db.run('UPDATE documents SET category_id = NULL WHERE category_id = ?', [id]);
    db.run('DELETE FROM categories WHERE id = ?', [id]);
    this.invalidateIndexCache();
    this.persist();
  }

  // -------------------- 문서 인덱싱 및 분류 --------------------

  private getCustomTagsForDocument(documentId: string): string[] {
    const rows = this.queryAll<{ name: string }>(
      `SELECT t.name
       FROM tags t
       INNER JOIN document_tags dt ON dt.tag_id = t.id
       WHERE dt.document_id = ?
       ORDER BY t.name COLLATE NOCASE ASC`,
      [documentId]
    );
    return rows.map((r) => r.name);
  }

  private mapDocumentRowToMetadata(row: DocumentRow): DocumentMetadata {
    const frontmatterTags = parseJsonStringArray(row.fm_tags_json);
    const customTags = this.getCustomTagsForDocument(row.id);
    const mergedTags = Array.from(new Set([...frontmatterTags, ...customTags])).sort((a, b) =>
      a.localeCompare(b, 'ko')
    );

    return {
      documentId: row.id,
      workspaceId: row.workspace_id,
      filePath: row.file_path,
      relativePath: row.rel_path,
      title: row.title,
      categoryId: row.category_id,
      isFavorite: row.is_favorite === 1,
      tags: mergedTags,
      frontmatterTags,
      frontmatterCategory: row.fm_category,
      mtimeMs: row.mtime_ms,
      sizeBytes: row.size_bytes
    };
  }

  private findOrCreateCategoryByName(categoryName: string): string {
    const existing = this.queryOne<{ id: string }>(
      'SELECT id FROM categories WHERE lower(name) = lower(?) LIMIT 1',
      [categoryName]
    );
    if (existing) {
      return existing.id;
    }
    const created = this.createCategory(categoryName, null, '#6366f1');
    return created.id;
  }

  upsertDocument(
    workspaceId: string,
    workspaceRootPath: string,
    filePath: string,
    rawContent: string,
    mtimeMs: number,
    sizeBytes: number,
    shouldPersist = true
  ): DocumentMetadata {
    const normalizedPath = normalizeAbsolutePath(filePath);
    const comparablePath = toComparablePath(normalizedPath);
    const relPath = toPosixRelativePath(workspaceRootPath, normalizedPath);
    const parsed = parseMarkdownMetadata(rawContent, normalizedPath);
    const db = this.getDb();

    const existing = this.queryOne<DocumentRow>(
      'SELECT * FROM documents WHERE comparable_path = ?',
      [comparablePath]
    );

    if (existing) {
      let categoryId = existing.category_id;
      if (!categoryId && parsed.frontmatterCategory) {
        categoryId = this.findOrCreateCategoryByName(parsed.frontmatterCategory);
      }

      db.run(
        `UPDATE documents
         SET rel_path = ?, file_path = ?, title = ?, content_hash = ?, plain_text = ?,
             category_id = ?, fm_tags_json = ?, fm_category = ?, mtime_ms = ?, size_bytes = ?
         WHERE id = ?`,
        [
          relPath,
          normalizedPath,
          parsed.title,
          parsed.contentHash,
          parsed.plainText,
          categoryId,
          JSON.stringify(parsed.frontmatterTags),
          parsed.frontmatterCategory,
          mtimeMs,
          sizeBytes,
          existing.id
        ]
      );

      if (shouldPersist) {
        this.persist();
      }
      this.invalidateIndexCache();
      const updated = this.queryOne<DocumentRow>('SELECT * FROM documents WHERE id = ?', [
        existing.id
      ]);
      if (!updated) {
        throw new Error('문서 갱신 후 조회에 실패했습니다.');
      }
      return this.mapDocumentRowToMetadata(updated);
    }

    // 동일 워크스페이스에서 파일이 외부 이동되어 기존 경로가 사라진 경우 해시로 메타데이터 재연결
    const orphanByHash = this.queryOne<DocumentRow>(
      'SELECT * FROM documents WHERE workspace_id = ? AND content_hash = ? LIMIT 1',
      [workspaceId, parsed.contentHash]
    );
    if (orphanByHash && !fs.existsSync(orphanByHash.file_path)) {
      db.run(
        `UPDATE documents
         SET rel_path = ?, file_path = ?, comparable_path = ?, title = ?, plain_text = ?,
             fm_tags_json = ?, fm_category = ?, mtime_ms = ?, size_bytes = ?
         WHERE id = ?`,
        [
          relPath,
          normalizedPath,
          comparablePath,
          parsed.title,
          parsed.plainText,
          JSON.stringify(parsed.frontmatterTags),
          parsed.frontmatterCategory,
          mtimeMs,
          sizeBytes,
          orphanByHash.id
        ]
      );
      if (shouldPersist) {
        this.persist();
      }
      this.invalidateIndexCache();
      const relinked = this.queryOne<DocumentRow>('SELECT * FROM documents WHERE id = ?', [
        orphanByHash.id
      ]);
      if (relinked) {
        return this.mapDocumentRowToMetadata(relinked);
      }
    }

    const docId = crypto.randomUUID();
    const categoryId = parsed.frontmatterCategory
      ? this.findOrCreateCategoryByName(parsed.frontmatterCategory)
      : null;

    db.run(
      `INSERT INTO documents (
        id, workspace_id, rel_path, file_path, comparable_path, title, content_hash,
        plain_text, category_id, is_favorite, fm_tags_json, fm_category, mtime_ms, size_bytes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
      [
        docId,
        workspaceId,
        relPath,
        normalizedPath,
        comparablePath,
        parsed.title,
        parsed.contentHash,
        parsed.plainText,
        categoryId,
        JSON.stringify(parsed.frontmatterTags),
        parsed.frontmatterCategory,
        mtimeMs,
        sizeBytes
      ]
    );

    if (shouldPersist) {
      this.persist();
    }
    this.invalidateIndexCache();
    const inserted = this.queryOne<DocumentRow>('SELECT * FROM documents WHERE id = ?', [docId]);
    if (!inserted) {
      throw new Error('문서 삽입 후 조회에 실패했습니다.');
    }
    return this.mapDocumentRowToMetadata(inserted);
  }

  flush(): void {
    this.invalidateIndexCache();
    this.persist();
  }

  getDocumentFingerprints(workspaceId: string): Map<string, DocumentFingerprint> {
    const rows = this.queryAll<{ comparable_path: string; mtime_ms: number; size_bytes: number }>(
      'SELECT comparable_path, mtime_ms, size_bytes FROM documents WHERE workspace_id = ?',
      [workspaceId]
    );
    const map = new Map<string, DocumentFingerprint>();
    for (const row of rows) {
      map.set(row.comparable_path, { mtimeMs: row.mtime_ms, sizeBytes: row.size_bytes });
    }
    return map;
  }

  /**
   * SQLite 캐시에 색인된 문서 목록으로 디스크 I/O 없이 파일 트리를 즉시 조립한다.
   */
  buildTreeFromCache(workspaceId: string, rootPath: string): FileNode[] {
    const rows = this.queryAll<{
      file_path: string;
      rel_path: string;
      mtime_ms: number;
      size_bytes: number;
    }>('SELECT file_path, rel_path, mtime_ms, size_bytes FROM documents WHERE workspace_id = ?', [
      workspaceId
    ]);
    if (rows.length === 0) {
      return [];
    }

    const rootChildren: FileNode[] = [];
    const dirMap = new Map<string, FileNode>();
    const normalizedRoot = normalizeAbsolutePath(rootPath);

    const ensureDirectory = (parts: string[]): FileNode[] => {
      let currentList = rootChildren;
      let accRel = '';
      for (const seg of parts) {
        accRel = accRel ? `${accRel}/${seg}` : seg;
        let dirNode = dirMap.get(accRel);
        if (!dirNode) {
          dirNode = {
            name: seg,
            path: normalizeAbsolutePath(path.join(normalizedRoot, ...accRel.split('/'))),
            relativePath: accRel,
            workspaceId,
            kind: 'directory',
            children: []
          };
          dirMap.set(accRel, dirNode);
          currentList.push(dirNode);
        }
        currentList = dirNode.children!;
      }
      return currentList;
    };

    for (const row of rows) {
      const segments = row.rel_path.split('/').filter(Boolean);
      if (segments.length === 0) continue;
      const fileName = segments[segments.length - 1];
      const dirSegments = segments.slice(0, -1);
      const targetList = ensureDirectory(dirSegments);
      targetList.push({
        name: fileName,
        path: row.file_path,
        relativePath: row.rel_path,
        workspaceId,
        kind: 'file',
        mtimeMs: row.mtime_ms,
        sizeBytes: row.size_bytes
      });
    }

    const sortNodes = (nodes: FileNode[]): void => {
      nodes.sort((a, b) => {
        if (a.kind !== b.kind) {
          return a.kind === 'directory' ? -1 : 1;
        }
        return a.name.localeCompare(b.name, 'ko');
      });
      for (const node of nodes) {
        if (node.children) {
          sortNodes(node.children);
        }
      }
    };

    sortNodes(rootChildren);
    return rootChildren;
  }

  getDocumentByPath(filePath: string): DocumentMetadata | null {
    const row = this.queryOne<DocumentRow>('SELECT * FROM documents WHERE comparable_path = ?', [
      toComparablePath(filePath)
    ]);
    return row ? this.mapDocumentRowToMetadata(row) : null;
  }

  getDocumentById(documentId: string): DocumentMetadata | null {
    const row = this.queryOne<DocumentRow>('SELECT * FROM documents WHERE id = ?', [documentId]);
    return row ? this.mapDocumentRowToMetadata(row) : null;
  }

  updateDocumentPath(workspaceRootPath: string, oldPath: string, newPath: string): void {
    const oldComparable = toComparablePath(oldPath);
    const normalizedNew = normalizeAbsolutePath(newPath);
    const newComparable = toComparablePath(normalizedNew);
    const newRelPath = toPosixRelativePath(workspaceRootPath, normalizedNew);

    this.getDb().run(
      'UPDATE documents SET file_path = ?, comparable_path = ?, rel_path = ? WHERE comparable_path = ?',
      [normalizedNew, newComparable, newRelPath, oldComparable]
    );
    this.invalidateIndexCache();
    this.persist();
  }

  updateDirectoryPrefix(workspaceRootPath: string, oldDir: string, newDir: string): void {
    const normalizedOld = normalizeAbsolutePath(oldDir);
    const normalizedNew = normalizeAbsolutePath(newDir);
    const oldPrefix = toComparablePath(normalizedOld) + path.sep;

    const rows = this.queryAll<DocumentRow>('SELECT * FROM documents');
    let changed = false;
    for (const row of rows) {
      if (row.comparable_path.startsWith(oldPrefix)) {
        const suffix = row.file_path.slice(normalizedOld.length);
        const updatedPath = normalizeAbsolutePath(normalizedNew + suffix);
        const updatedRel = toPosixRelativePath(workspaceRootPath, updatedPath);
        this.getDb().run(
          'UPDATE documents SET file_path = ?, comparable_path = ?, rel_path = ? WHERE id = ?',
          [updatedPath, toComparablePath(updatedPath), updatedRel, row.id]
        );
        changed = true;
      }
    }
    if (changed) {
      this.invalidateIndexCache();
      this.persist();
    }
  }

  removeDocumentByPath(filePath: string): void {
    this.getDb().run('DELETE FROM documents WHERE comparable_path = ?', [
      toComparablePath(filePath)
    ]);
    this.cleanupUnusedTags();
    this.invalidateIndexCache();
    this.persist();
  }

  pruneMissingDocuments(workspaceId: string, activeComparablePaths: ReadonlySet<string>): boolean {
    const rows = this.queryAll<{ id: string; comparable_path: string }>(
      'SELECT id, comparable_path FROM documents WHERE workspace_id = ?',
      [workspaceId]
    );
    let deleted = false;
    for (const row of rows) {
      if (!activeComparablePaths.has(row.comparable_path)) {
        this.getDb().run('DELETE FROM documents WHERE id = ?', [row.id]);
        deleted = true;
      }
    }
    if (deleted) {
      this.cleanupUnusedTags();
      this.invalidateIndexCache();
      this.persist();
    }
    return deleted;
  }

  setDocumentCategory(documentId: string, categoryId: string | null): DocumentMetadata {
    this.getDb().run('UPDATE documents SET category_id = ? WHERE id = ?', [categoryId, documentId]);
    this.invalidateIndexCache();
    this.persist();
    const updated = this.getDocumentById(documentId);
    if (!updated) {
      throw new Error('문서를 찾을 수 없습니다.');
    }
    return updated;
  }

  toggleFavorite(documentId: string): DocumentMetadata {
    const row = this.queryOne<{ is_favorite: number }>(
      'SELECT is_favorite FROM documents WHERE id = ?',
      [documentId]
    );
    if (!row) {
      throw new Error('문서를 찾을 수 없습니다.');
    }
    const nextValue = row.is_favorite === 1 ? 0 : 1;
    this.getDb().run('UPDATE documents SET is_favorite = ? WHERE id = ?', [nextValue, documentId]);
    this.invalidateIndexCache();
    this.persist();
    const updated = this.getDocumentById(documentId);
    if (!updated) {
      throw new Error('문서를 찾을 수 없습니다.');
    }
    return updated;
  }

  setDocumentTags(documentId: string, tags: string[]): DocumentMetadata {
    const row = this.queryOne<DocumentRow>('SELECT * FROM documents WHERE id = ?', [documentId]);
    if (!row) {
      throw new Error('문서를 찾을 수 없습니다.');
    }

    const frontmatterTags = new Set(
      parseJsonStringArray(row.fm_tags_json).map((t) => t.toLowerCase())
    );
    const cleaned = Array.from(
      new Set(
        tags
          .map((t) => t.trim())
          .filter((t) => t.length > 0 && !frontmatterTags.has(t.toLowerCase()))
      )
    );

    const db = this.getDb();
    db.run('DELETE FROM document_tags WHERE document_id = ?', [documentId]);

    for (const tagName of cleaned) {
      let tagRow = this.queryOne<{ id: string }>('SELECT id FROM tags WHERE name = ?', [tagName]);
      if (!tagRow) {
        const tagId = crypto.randomUUID();
        db.run('INSERT INTO tags (id, name) VALUES (?, ?)', [tagId, tagName]);
        tagRow = { id: tagId };
      }
      db.run('INSERT OR IGNORE INTO document_tags (document_id, tag_id) VALUES (?, ?)', [
        documentId,
        tagRow.id
      ]);
    }

    this.cleanupUnusedTags();
    this.invalidateIndexCache();
    this.persist();
    const updated = this.getDocumentById(documentId);
    if (!updated) {
      throw new Error('문서를 찾을 수 없습니다.');
    }
    return updated;
  }

  private cleanupUnusedTags(): void {
    this.getDb().run(
      'DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM document_tags)'
    );
  }

  /**
   * 단 2회의 SQL 조회로 문서와 태그 전체를 메모리 인덱스로 일괄 적재해 N+1 쿼리를 제거한다.
   */
  private ensureIndexCache(): IndexedDocEntry[] {
    if (this.cachedIndex) {
      return this.cachedIndex;
    }

    const docRows = this.queryAll<DocumentRow>('SELECT * FROM documents ORDER BY mtime_ms DESC');
    const tagRows = this.queryAll<{ document_id: string; name: string }>(
      `SELECT dt.document_id, t.name
       FROM document_tags dt
       INNER JOIN tags t ON t.id = dt.tag_id`
    );

    const customTagsByDoc = new Map<string, string[]>();
    for (const tr of tagRows) {
      const list = customTagsByDoc.get(tr.document_id);
      if (list) {
        list.push(tr.name);
      } else {
        customTagsByDoc.set(tr.document_id, [tr.name]);
      }
    }

    const entries: IndexedDocEntry[] = docRows.map((row) => {
      const fmTags = parseJsonStringArray(row.fm_tags_json);
      const customTags = customTagsByDoc.get(row.id) ?? [];
      const mergedTags = Array.from(new Set([...fmTags, ...customTags])).sort((a, b) =>
        a.localeCompare(b, 'ko')
      );

      return {
        documentId: row.id,
        workspaceId: row.workspace_id,
        filePath: row.file_path,
        relativePath: row.rel_path,
        title: row.title,
        plainText: row.plain_text,
        categoryId: row.category_id,
        isFavorite: row.is_favorite === 1,
        tags: mergedTags,
        mtimeMs: row.mtime_ms,
        titleLower: row.title.toLowerCase(),
        relPathLower: row.rel_path.toLowerCase(),
        plainTextLower: row.plain_text.toLowerCase(),
        tagsLower: mergedTags.map((t) => t.toLowerCase())
      };
    });

    this.cachedIndex = entries;
    return entries;
  }

  listTags(): TagSummary[] {
    const entries = this.ensureIndexCache();
    const tagCountMap = new Map<string, number>();

    for (const entry of entries) {
      for (const tag of entry.tags) {
        tagCountMap.set(tag, (tagCountMap.get(tag) ?? 0) + 1);
      }
    }

    return Array.from(tagCountMap.entries())
      .map(([name, count]) => ({
        id: name.toLowerCase(),
        name,
        count
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko'));
  }

  searchDocuments(filter: SearchFilter): SearchResponse {
    const entries = this.ensureIndexCache();
    const queryLower = filter.query?.trim().toLowerCase() ?? '';
    const targetTagLower = filter.tag?.trim().toLowerCase() ?? '';
    const offset = Math.max(0, filter.offset ?? 0);
    const limit = Math.max(1, Math.min(1000, filter.limit ?? 150));

    let totalCount = 0;
    const items: SearchResultItem[] = [];

    for (const entry of entries) {
      if (filter.workspaceId && entry.workspaceId !== filter.workspaceId) {
        continue;
      }
      if (filter.categoryId && entry.categoryId !== filter.categoryId) {
        continue;
      }
      if (filter.favoritesOnly && !entry.isFavorite) {
        continue;
      }
      if (targetTagLower && !entry.tagsLower.includes(targetTagLower)) {
        continue;
      }

      let bodyIdx = -1;
      if (queryLower) {
        const titleMatch = entry.titleLower.includes(queryLower);
        const pathMatch = entry.relPathLower.includes(queryLower);
        const tagMatch = entry.tagsLower.some((t) => t.includes(queryLower));
        bodyIdx = entry.plainTextLower.indexOf(queryLower);

        if (!titleMatch && !pathMatch && !tagMatch && bodyIdx === -1) {
          continue;
        }
      }

      if (totalCount >= offset && items.length < limit) {
        let snippet = entry.plainText.slice(0, 140);
        if (queryLower && bodyIdx !== -1) {
          const start = Math.max(0, bodyIdx - 45);
          const end = Math.min(entry.plainText.length, bodyIdx + queryLower.length + 95);
          const prefix = start > 0 ? '...' : '';
          const suffix = end < entry.plainText.length ? '...' : '';
          snippet = `${prefix}${entry.plainText.slice(start, end)}${suffix}`;
        }

        items.push({
          documentId: entry.documentId,
          workspaceId: entry.workspaceId,
          filePath: entry.filePath,
          relativePath: entry.relativePath,
          title: entry.title,
          snippet,
          categoryId: entry.categoryId,
          isFavorite: entry.isFavorite,
          tags: entry.tags,
          mtimeMs: entry.mtimeMs
        });
      }

      totalCount += 1;
    }

    return {
      items,
      totalCount,
      hasMore: offset + items.length < totalCount
    };
  }

  // -------------------- 문서 위치 책갈피 --------------------

  listBookmarks(documentId?: string): DocumentBookmark[] {
    const sql = documentId
      ? `SELECT b.*, d.file_path, d.title AS document_title
         FROM bookmarks b
         INNER JOIN documents d ON d.id = b.document_id
         WHERE b.document_id = ?
         ORDER BY b.created_at DESC`
      : `SELECT b.*, d.file_path, d.title AS document_title
         FROM bookmarks b
         INNER JOIN documents d ON d.id = b.document_id
         ORDER BY b.created_at DESC`;

    const rows = this.queryAll<{
      id: string;
      document_id: string;
      file_path: string;
      document_title: string;
      quote_text: string;
      heading_id: string | null;
      heading_text: string | null;
      scroll_ratio: number;
      note: string;
      tags_json: string;
      color: string;
      created_at: number;
    }>(sql, documentId ? [documentId] : []);

    return rows.map((r) => ({
      id: r.id,
      documentId: r.document_id,
      filePath: r.file_path,
      documentTitle: r.document_title,
      quoteText: r.quote_text,
      headingId: r.heading_id,
      headingText: r.heading_text,
      scrollRatio: r.scroll_ratio,
      note: r.note,
      tags: parseJsonStringArray(r.tags_json),
      color: r.color,
      createdAt: r.created_at
    }));
  }

  createBookmark(req: CreateBookmarkRequest): DocumentBookmark {
    const doc = this.getDocumentById(req.documentId);
    if (!doc) {
      throw new Error('책갈피를 추가할 문서를 찾을 수 없습니다.');
    }

    const id = crypto.randomUUID();
    const quoteText = req.quoteText.trim().slice(0, 400);
    const note = req.note.trim();
    const cleanedTags = Array.from(
      new Set(req.tags.map((t) => t.trim()).filter((t) => t.length > 0))
    );
    const safeColor = req.color && /^#[0-9a-fA-F]{6}$/.test(req.color) ? req.color : '#f59e0b';
    const scrollRatio = Number.isFinite(req.scrollRatio)
      ? Math.max(0, Math.min(1, req.scrollRatio))
      : 0;
    const createdAt = Date.now();

    this.getDb().run(
      `INSERT INTO bookmarks (
        id, document_id, quote_text, heading_id, heading_text, scroll_ratio,
        note, tags_json, color, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        req.documentId,
        quoteText,
        req.headingId,
        req.headingText,
        scrollRatio,
        note,
        JSON.stringify(cleanedTags),
        safeColor,
        createdAt
      ]
    );
    this.persist();

    return {
      id,
      documentId: req.documentId,
      filePath: doc.filePath,
      documentTitle: doc.title,
      quoteText,
      headingId: req.headingId,
      headingText: req.headingText,
      scrollRatio,
      note,
      tags: cleanedTags,
      color: safeColor,
      createdAt
    };
  }

  updateBookmark(req: UpdateBookmarkRequest): DocumentBookmark {
    const note = req.note.trim();
    const cleanedTags = Array.from(
      new Set(req.tags.map((t) => t.trim()).filter((t) => t.length > 0))
    );
    const safeColor = req.color && /^#[0-9a-fA-F]{6}$/.test(req.color) ? req.color : '#f59e0b';

    this.getDb().run('UPDATE bookmarks SET note = ?, tags_json = ?, color = ? WHERE id = ?', [
      note,
      JSON.stringify(cleanedTags),
      safeColor,
      req.id
    ]);
    this.persist();

    const rows = this.listBookmarks();
    const updated = rows.find((b) => b.id === req.id);
    if (!updated) {
      throw new Error('책갈피를 찾을 수 없습니다.');
    }
    return updated;
  }

  deleteBookmark(id: string): void {
    this.getDb().run('DELETE FROM bookmarks WHERE id = ?', [id]);
    this.persist();
  }
}
