import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Edit3,
  ExternalLink,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Trash2
} from 'lucide-react';
import type { FileNode } from '@shared/types';
import { isWslUncPath } from '@shared/wslPath';
import { isMacPlatform } from '../lib/platform';
import { useAppStore } from '../store/useAppStore';

interface FileTreeProps {
  nodes: FileNode[];
  workspaceId: string;
  depth?: number;
}

interface InlineActionState {
  mode: 'create-file' | 'create-dir' | 'rename';
  targetPath: string;
  value: string;
}

export const FileTree: React.FC<FileTreeProps> = ({ nodes, workspaceId, depth = 0 }) => {
  const {
    runtimeInfo,
    activeDocument,
    openDocument,
    selectedExportPaths,
    toggleExportPathSelection,
    createEntry,
    renameEntry,
    moveEntry,
    trashEntry
  } = useAppStore();

  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({});
  const [inlineAction, setInlineAction] = useState<InlineActionState | null>(null);
  const [dragOverDir, setDragOverDir] = useState<string | null>(null);

  const isMac = isMacPlatform(runtimeInfo?.platform);

  const toggleDir = (dirPath: string): void => {
    setExpandedDirs((prev) => ({ ...prev, [dirPath]: !prev[dirPath] }));
  };

  const submitInlineAction = async (): Promise<void> => {
    if (!inlineAction) return;
    const trimmed = inlineAction.value.trim();
    if (!trimmed) {
      setInlineAction(null);
      return;
    }

    if (inlineAction.mode === 'create-file') {
      await createEntry(workspaceId, inlineAction.targetPath, trimmed, 'file');
      setExpandedDirs((prev) => ({ ...prev, [inlineAction.targetPath]: true }));
    } else if (inlineAction.mode === 'create-dir') {
      await createEntry(workspaceId, inlineAction.targetPath, trimmed, 'directory');
      setExpandedDirs((prev) => ({ ...prev, [inlineAction.targetPath]: true }));
    } else if (inlineAction.mode === 'rename') {
      await renameEntry(workspaceId, inlineAction.targetPath, trimmed);
    }
    setInlineAction(null);
  };

  return (
    <ul className="space-y-0.5">
      {nodes.map((node) => {
        const isDir = node.kind === 'directory';
        const isExpanded = Boolean(expandedDirs[node.path]);
        const isActive = activeDocument?.filePath === node.path;
        const isChecked = selectedExportPaths.includes(node.path);
        const isRenamingThis =
          inlineAction?.mode === 'rename' && inlineAction.targetPath === node.path;

        return (
          <li key={node.path}>
            <div
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(
                  'application/x-markdown-shelf-node',
                  JSON.stringify({ workspaceId, sourcePath: node.path })
                );
              }}
              onDragOver={(e) => {
                if (isDir) {
                  e.preventDefault();
                  setDragOverDir(node.path);
                }
              }}
              onDragLeave={() => {
                if (dragOverDir === node.path) {
                  setDragOverDir(null);
                }
              }}
              onDrop={(e) => {
                if (!isDir) return;
                e.preventDefault();
                setDragOverDir(null);
                const raw = e.dataTransfer.getData('application/x-markdown-shelf-node');
                if (!raw) return;
                try {
                  const payload = JSON.parse(raw) as { workspaceId: string; sourcePath: string };
                  if (payload.workspaceId === workspaceId && payload.sourcePath !== node.path) {
                    void moveEntry(workspaceId, payload.sourcePath, node.path);
                  }
                } catch {
                  // 무시
                }
              }}
              style={{ paddingLeft: `${depth * 14 + 6}px` }}
              className={`group flex items-center gap-1 pr-1.5 py-1 rounded text-xs cursor-pointer ${
                dragOverDir === node.path
                  ? 'bg-blue-100 dark:bg-blue-900/50 ring-1 ring-blue-400'
                  : isActive
                    ? 'bg-blue-50 text-blue-700 font-medium dark:bg-blue-950/60 dark:text-blue-300'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
              onClick={() => {
                if (isRenamingThis) return;
                if (isDir) {
                  toggleDir(node.path);
                } else {
                  void openDocument(node.path);
                }
              }}
            >
              {isDir ? (
                <span className="text-slate-400 shrink-0">
                  {isExpanded ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                </span>
              ) : (
                <input
                  type="checkbox"
                  checked={isChecked}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => toggleExportPathSelection(node.path)}
                  className="w-3 h-3 accent-blue-600 shrink-0"
                  title="일괄/병합 내보내기 대상 선택"
                />
              )}

              {isDir ? (
                isExpanded ? (
                  <FolderOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                ) : (
                  <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                )
              ) : (
                <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}

              {isRenamingThis ? (
                <input
                  autoFocus
                  type="text"
                  value={inlineAction.value}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setInlineAction({ ...inlineAction, value: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      void submitInlineAction();
                    } else if (e.key === 'Escape') {
                      setInlineAction(null);
                    }
                  }}
                  onBlur={() => void submitInlineAction()}
                  className="flex-1 min-w-0 px-1 py-0.5 text-xs bg-white dark:bg-slate-900 border border-blue-500 rounded outline-none"
                />
              ) : (
                <span className="truncate flex-1" title={node.relativePath}>
                  {node.name}
                </span>
              )}

              {!isRenamingThis && (
                <div
                  className="hidden group-hover:flex items-center gap-0.5 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  {isDir && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setExpandedDirs((prev) => ({ ...prev, [node.path]: true }));
                          setInlineAction({ mode: 'create-file', targetPath: node.path, value: '' });
                        }}
                        className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700"
                        title="새 마크다운 파일"
                      >
                        <FilePlus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setExpandedDirs((prev) => ({ ...prev, [node.path]: true }));
                          setInlineAction({ mode: 'create-dir', targetPath: node.path, value: '' });
                        }}
                        className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700"
                        title="새 폴더"
                      >
                        <FolderPlus className="w-3 h-3" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setInlineAction({ mode: 'rename', targetPath: node.path, value: node.name })
                    }
                    className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700"
                    title="이름 변경"
                  >
                    <Edit3 className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void window.mdApi.revealInExplorer(node.path)}
                    className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700"
                    title={isMac ? 'Finder에서 보기' : '탐색기에서 열기'}
                  >
                    <ExternalLink className="w-3 h-3" />
                  </button>
                  {!isWslUncPath(node.path) && (
                    <button
                      type="button"
                      onClick={() => void trashEntry(workspaceId, node.path)}
                      className="p-0.5 rounded hover:bg-red-100 text-red-600 dark:hover:bg-red-900/40"
                      title="휴지통으로 이동"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {isDir &&
              isExpanded &&
              (inlineAction?.mode === 'create-file' || inlineAction?.mode === 'create-dir') &&
              inlineAction.targetPath === node.path && (
                <div style={{ paddingLeft: `${(depth + 1) * 14 + 12}px` }} className="pr-2 py-1">
                  <input
                    autoFocus
                    type="text"
                    value={inlineAction.value}
                    placeholder={
                      inlineAction.mode === 'create-file' ? '새 파일명.md' : '새 폴더명'
                    }
                    onChange={(e) => setInlineAction({ ...inlineAction, value: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        void submitInlineAction();
                      } else if (e.key === 'Escape') {
                        setInlineAction(null);
                      }
                    }}
                    onBlur={() => void submitInlineAction()}
                    className="w-full px-1.5 py-0.5 text-xs bg-white dark:bg-slate-900 border border-blue-500 rounded outline-none"
                  />
                </div>
              )}

            {isDir && isExpanded && node.children && node.children.length > 0 && (
              <FileTree nodes={node.children} workspaceId={workspaceId} depth={depth + 1} />
            )}
          </li>
        );
      })}
    </ul>
  );
};
