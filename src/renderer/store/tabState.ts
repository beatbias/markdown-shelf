import type { DocumentContent } from '@shared/types';

export interface DocumentTab {
  id: string;
  instanceId: string;
  filePath: string;
  workspaceId: string;
  document: DocumentContent;
  editorContent: string;
  isDirty: boolean;
  hasExternalConflict: boolean;
  scrollTop: number;
}

let tabInstanceCounter = 0;

function nextTabInstanceId(tabId: string): string {
  tabInstanceCounter += 1;
  return `${tabId}#${tabInstanceCounter}`;
}

export function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n/g, '\n');
}

export function isContentModified(editorContent: string, rawContent: string): boolean {
  return normalizeLineEndings(editorContent) !== normalizeLineEndings(rawContent);
}

export function restoreOriginalLineEndings(editorContent: string, rawContent: string): string {
  const usesCrlf = rawContent.includes('\r\n');
  const normalized = normalizeLineEndings(editorContent);
  return usesCrlf ? normalized.replace(/\n/g, '\r\n') : normalized;
}

export interface TabCollectionResult {
  tabs: DocumentTab[];
  activeTabId: string | null;
}

function isWindowsStylePath(filePath: string): boolean {
  return /^[a-zA-Z]:[\\/]|^(?:\\\\|\/\/)/.test(filePath);
}

function normalizeDisplayPath(filePath: string): string {
  return isWindowsStylePath(filePath)
    ? filePath.replace(/\//g, '\\')
    : filePath.replace(/\\/g, '/');
}

function toCanonicalPosixPath(filePath: string): string {
  const posix = filePath.replace(/\\/g, '/');
  if (posix.length > 1 && posix.endsWith('/')) {
    return posix.replace(/\/+$/, '');
  }
  return posix;
}

/**
 * OS별 경로 구분자를 표준화하고 대소문자를 정규화해 고유 탭 ID를 생성한다.
 */
export function toTabId(filePath: string): string {
  return toCanonicalPosixPath(filePath).toLowerCase();
}

export function findTabById(tabs: readonly DocumentTab[], tabId: string | null): DocumentTab | null {
  if (!tabId) return null;
  return tabs.find((t) => t.id === tabId) ?? null;
}

/**
 * 문서를 탭 목록에 추가하거나 이미 열린 탭을 활성화한다.
 * 이미 열려 있는 탭에 미저장 변경사항(isDirty)이 있으면 편집 내용을 덮어쓰지 않고 유지한다.
 */
export function upsertTab(
  tabs: readonly DocumentTab[],
  doc: DocumentContent,
  options?: { forceReload?: boolean }
): TabCollectionResult {
  const id = toTabId(doc.filePath);
  const existingIdx = tabs.findIndex((t) => t.id === id);

  if (existingIdx !== -1) {
    const existing = tabs[existingIdx];
    const shouldReplaceContent = options?.forceReload || !existing.isDirty;
    const updatedTab: DocumentTab = {
      ...existing,
      filePath: doc.filePath,
      workspaceId: doc.workspaceId,
      document: doc,
      editorContent: shouldReplaceContent ? doc.rawContent : existing.editorContent,
      isDirty: shouldReplaceContent ? false : existing.isDirty,
      hasExternalConflict: shouldReplaceContent ? false : existing.hasExternalConflict
    };
    const nextTabs = [...tabs];
    nextTabs[existingIdx] = updatedTab;
    return { tabs: nextTabs, activeTabId: id };
  }

  const newTab: DocumentTab = {
    id,
    instanceId: nextTabInstanceId(id),
    filePath: doc.filePath,
    workspaceId: doc.workspaceId,
    document: doc,
    editorContent: doc.rawContent,
    isDirty: false,
    hasExternalConflict: false,
    scrollTop: 0
  };
  return { tabs: [...tabs, newTab], activeTabId: id };
}

/**
 * 지정한 탭들을 목록에서 제거하고, 활성 탭이 제거된 경우 인접 탭을 자동 선택한다.
 */
export function removeTabs(
  tabs: readonly DocumentTab[],
  activeTabId: string | null,
  targetIds: ReadonlySet<string>
): TabCollectionResult {
  if (targetIds.size === 0) {
    return { tabs: [...tabs], activeTabId };
  }

  const prevActiveIdx = activeTabId ? tabs.findIndex((t) => t.id === activeTabId) : -1;
  const remaining = tabs.filter((t) => !targetIds.has(t.id));

  if (remaining.length === 0) {
    return { tabs: [], activeTabId: null };
  }

  if (activeTabId && !targetIds.has(activeTabId)) {
    return { tabs: remaining, activeTabId };
  }

  // 닫힌 활성 탭의 좌측(또는 첫 번째) 인접 탭을 선택
  const nextIdx = Math.max(0, Math.min(prevActiveIdx - 1, remaining.length - 1));
  return { tabs: remaining, activeTabId: remaining[nextIdx].id };
}

export function removeTab(
  tabs: readonly DocumentTab[],
  activeTabId: string | null,
  targetTabId: string
): TabCollectionResult {
  return removeTabs(tabs, activeTabId, new Set([targetTabId]));
}

export function removeOtherTabs(
  tabs: readonly DocumentTab[],
  keepTabId: string
): TabCollectionResult {
  const kept = tabs.find((t) => t.id === keepTabId);
  if (!kept) {
    return { tabs: [], activeTabId: null };
  }
  return { tabs: [kept], activeTabId: kept.id };
}

export function reorderTabs(
  tabs: readonly DocumentTab[],
  fromIndex: number,
  toIndex: number
): DocumentTab[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= tabs.length ||
    toIndex >= tabs.length
  ) {
    return [...tabs];
  }
  const next = [...tabs];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/**
 * 단일 파일 또는 디렉터리의 이름 변경·이동 시 영향받는 열린 탭 경로와 ID를 일괄 갱신한다.
 */
export function renameTabPaths(
  tabs: readonly DocumentTab[],
  activeTabId: string | null,
  oldPath: string,
  newPath: string
): TabCollectionResult {
  const oldNormId = toTabId(oldPath);
  const oldPrefix = oldNormId.endsWith('/') ? oldNormId : `${oldNormId}/`;
  const oldPosixBase = toCanonicalPosixPath(oldPath);
  const normalizedNewRaw = normalizeDisplayPath(newPath).replace(/[\\/]+$/, '') || normalizeDisplayPath(newPath);
  const useBackslash = isWindowsStylePath(normalizedNewRaw);

  let nextActiveId = activeTabId;

  const nextTabs = tabs.map((tab) => {
    if (tab.id === oldNormId) {
      const nextId = toTabId(normalizedNewRaw);
      if (activeTabId === tab.id) {
        nextActiveId = nextId;
      }
      return {
        ...tab,
        id: nextId,
        filePath: normalizedNewRaw,
        document: {
          ...tab.document,
          filePath: normalizedNewRaw,
          metadata: {
            ...tab.document.metadata,
            filePath: normalizedNewRaw
          }
        }
      };
    }

    if (tab.id.startsWith(oldPrefix)) {
      const tabPosix = toCanonicalPosixPath(tab.filePath);
      const posixSuffix = tabPosix.slice(oldPosixBase.length);
      const formattedSuffix = useBackslash ? posixSuffix.replace(/\//g, '\\') : posixSuffix;
      const updatedPath = `${normalizedNewRaw}${formattedSuffix}`;
      const nextId = toTabId(updatedPath);
      if (activeTabId === tab.id) {
        nextActiveId = nextId;
      }
      return {
        ...tab,
        id: nextId,
        filePath: updatedPath,
        document: {
          ...tab.document,
          filePath: updatedPath,
          metadata: {
            ...tab.document.metadata,
            filePath: updatedPath
          }
        }
      };
    }

    return tab;
  });

  return { tabs: nextTabs, activeTabId: nextActiveId };
}

export function removeTabsByWorkspace(
  tabs: readonly DocumentTab[],
  activeTabId: string | null,
  workspaceId: string
): TabCollectionResult {
  const targetIds = new Set(tabs.filter((t) => t.workspaceId === workspaceId).map((t) => t.id));
  return removeTabs(tabs, activeTabId, targetIds);
}

export function removeTabsByPathPrefix(
  tabs: readonly DocumentTab[],
  activeTabId: string | null,
  targetPath: string
): TabCollectionResult {
  const targetId = toTabId(targetPath);
  const prefix = targetId.endsWith('/') ? targetId : `${targetId}/`;
  const targetIds = new Set(
    tabs.filter((t) => t.id === targetId || t.id.startsWith(prefix)).map((t) => t.id)
  );
  return removeTabs(tabs, activeTabId, targetIds);
}
