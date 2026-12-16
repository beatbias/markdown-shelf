import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Folder,
  FolderOpen,
  FolderPlus,
  Home,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Terminal,
  X
} from 'lucide-react';
import type { WslDirectoryListResult, WslDistroInfo } from '@shared/types';
import { isWslUncPath } from '@shared/wslPath';
import { useAppStore } from '../store/useAppStore';

export const WslWorkspaceModal: React.FC = () => {
  const { wslModalOpen, setWslModalOpen, addWorkspaceByPath, pickAndAddWorkspace } = useAppStore();

  const [distros, setDistros] = useState<WslDistroInfo[]>([]);
  const [selectedDistro, setSelectedDistro] = useState('');
  const [loadingDistros, setLoadingDistros] = useState(false);
  const [distroError, setDistroError] = useState<string | null>(null);

  const [homeLinuxPath, setHomeLinuxPath] = useState('');
  const [pathInput, setPathInput] = useState('');
  const [includeHidden, setIncludeHidden] = useState(false);
  const [dirState, setDirState] = useState<WslDirectoryListResult | null>(null);
  const [loadingDir, setLoadingDir] = useState(false);
  const [dirError, setDirError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const browseDirectory = useCallback(
    async (distro: string, rawPath: string, showHidden: boolean): Promise<void> => {
      if (!distro && !isWslUncPath(rawPath)) return;
      setLoadingDir(true);
      setDirError(null);
      try {
        const res = await window.mdApi.listWslSubdirectories(distro, rawPath, showHidden);
        setDirState(res);
        setPathInput(res.linuxPath);
      } catch (err) {
        setDirError(err instanceof Error ? err.message : 'WSL 디렉터리 조회에 실패했습니다.');
      } finally {
        setLoadingDir(false);
      }
    },
    []
  );

  const loadDistroHome = useCallback(
    async (distro: string, showHidden: boolean): Promise<void> => {
      if (!distro) return;
      setLoadingDir(true);
      setDirError(null);
      setDirState(null);
      try {
        const home = await window.mdApi.resolveWslHome(distro);
        setHomeLinuxPath(home.linuxHome);
        setPathInput(home.linuxHome);
        const res = await window.mdApi.listWslSubdirectories(distro, home.linuxHome, showHidden);
        setDirState(res);
      } catch (err) {
        setDirError(err instanceof Error ? err.message : 'WSL 홈 디렉터리 조회에 실패했습니다.');
      } finally {
        setLoadingDir(false);
      }
    },
    []
  );

  const loadDistros = useCallback(async (): Promise<void> => {
    setLoadingDistros(true);
    setDistroError(null);
    setDirError(null);
    try {
      const list = await window.mdApi.listWslDistros();
      setDistros(list);
      if (list.length === 0) {
        setDistroError(
          '설치된 WSL 배포판을 찾지 못했습니다. 아래 경로 입력칸에 \\\\wsl.localhost\\<배포판>\\home\\... 형식으로 직접 입력할 수 있습니다.'
        );
      } else {
        const initial = list[0].name;
        setSelectedDistro(initial);
        void loadDistroHome(initial, false);
      }
    } catch (err) {
      setDistroError(err instanceof Error ? err.message : 'WSL 배포판 목록 조회에 실패했습니다.');
    } finally {
      setLoadingDistros(false);
    }
  }, [loadDistroHome]);

  useEffect(() => {
    if (!wslModalOpen) return;
    setIncludeHidden(false);
    void loadDistros();
  }, [wslModalOpen, loadDistros]);

  useEffect(() => {
    if (!wslModalOpen) return;
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setWslModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [wslModalOpen, setWslModalOpen]);

  if (!wslModalOpen) {
    return null;
  }

  const handleSelectDistro = (distroName: string): void => {
    setSelectedDistro(distroName);
    void loadDistroHome(distroName, includeHidden);
  };

  const handleNavigateSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    void browseDirectory(selectedDistro, pathInput, includeHidden);
  };

  const handleToggleHidden = (nextHidden: boolean): void => {
    setIncludeHidden(nextHidden);
    const targetPath = dirState?.linuxPath || pathInput;
    if (selectedDistro && targetPath) {
      void browseDirectory(selectedDistro, targetPath, nextHidden);
    }
  };

  const handleAddCurrent = async (): Promise<void> => {
    const trimmedInput = pathInput.trim();
    const targetUnc =
      dirState && dirState.linuxPath === trimmedInput
        ? dirState.uncPath
        : isWslUncPath(trimmedInput)
          ? trimmedInput
          : dirState?.uncPath ?? '';

    if (!targetUnc) {
      setDirError('먼저 경로로 이동하거나 유효한 WSL UNC 경로를 입력하십시오.');
      return;
    }

    setSubmitting(true);
    try {
      const ok = await addWorkspaceByPath(targetUnc);
      if (ok) {
        setWslModalOpen(false);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenSystemDialog = async (): Promise<void> => {
    const startUnc = dirState?.uncPath || (isWslUncPath(pathInput.trim()) ? pathInput.trim() : undefined);
    setWslModalOpen(false);
    await pickAndAddWorkspace(startUnc);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="WSL 폴더 추가"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          setWslModalOpen(false);
        }
      }}
    >
      <div className="w-full max-w-2xl h-[590px] max-h-[86vh] flex flex-col rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        {/* 헤더 */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-sm font-semibold">WSL 디렉터리 추가</h2>
          </div>
          <button
            type="button"
            onClick={() => setWslModalOpen(false)}
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
            title="닫기 (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 본문 */}
        <div className="p-4 flex flex-col gap-3 flex-1 min-h-0 overflow-hidden text-xs">
          {/* 배포판 선택 바 */}
          <div className="space-y-1.5 shrink-0">
            <div className="flex items-center justify-between">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                WSL 배포판 선택
              </label>
              <button
                type="button"
                disabled={loadingDistros}
                onClick={() => void loadDistros()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 text-[11px]"
              >
                <RefreshCw className={`w-3 h-3 ${loadingDistros ? 'animate-spin' : ''}`} />
                <span>새로고침</span>
              </button>
            </div>

            {loadingDistros ? (
              <div className="flex items-center gap-2 py-2 text-slate-500">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>설치된 WSL 배포판을 확인하고 있습니다...</span>
              </div>
            ) : distros.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {distros.map((d) => {
                  const active = d.name === selectedDistro;
                  const running = d.state.toLowerCase() === 'running';
                  return (
                    <button
                      key={d.name}
                      type="button"
                      onClick={() => handleSelectDistro(d.name)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                        active
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          running
                            ? active
                              ? 'bg-emerald-300'
                              : 'bg-emerald-500'
                            : active
                              ? 'bg-white/40'
                              : 'bg-slate-400'
                        }`}
                        title={d.state}
                      />
                      <span>{d.name}</span>
                      {d.isDefault && (
                        <span
                          className={`text-[10px] px-1 rounded ${
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-slate-200 dark:bg-slate-800 opacity-75'
                          }`}
                        >
                          기본
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : null}

            {distroError && (
              <div className="p-2.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 flex items-start gap-2 text-[11px]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{distroError}</span>
              </div>
            )}
          </div>

          {/* 경로 입력 및 이동 바 */}
          <form onSubmit={handleNavigateSubmit} className="space-y-1.5 shrink-0">
            <div className="flex items-center justify-between">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                디렉터리 경로 (Linux 경로 또는 \\wsl.localhost\... 직접 입력)
              </label>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeHidden}
                  onChange={(e) => handleToggleHidden(e.target.checked)}
                  className="accent-blue-600"
                />
                <span>숨김 폴더 표시</span>
              </label>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!selectedDistro || !homeLinuxPath || loadingDir}
                onClick={() => void browseDirectory(selectedDistro, homeLinuxPath, includeHidden)}
                className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                title="홈 디렉터리(~)로 이동"
              >
                <Home className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={!dirState?.parentLinuxPath || loadingDir}
                onClick={() => {
                  if (dirState?.parentLinuxPath) {
                    void browseDirectory(selectedDistro, dirState.parentLinuxPath, includeHidden);
                  }
                }}
                className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                title="상위 폴더로 이동"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <input
                type="text"
                value={pathInput}
                onChange={(e) => setPathInput(e.target.value)}
                placeholder="/home/user/docs 또는 \\wsl.localhost\Ubuntu\home\user"
                className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs"
              />
              <button
                type="submit"
                disabled={loadingDir || (!selectedDistro && !isWslUncPath(pathInput))}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 font-medium"
              >
                이동
              </button>
            </div>
            {dirState && (
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                연결 경로: {dirState.uncPath}
              </div>
            )}
          </form>

          {dirError && (
            <div className="p-2.5 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-[11px] shrink-0 whitespace-pre-wrap break-words">
              {dirError}
            </div>
          )}

          {/* 하위 폴더 탐색 목록 */}
          <div className="flex-1 min-h-0 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 overflow-y-auto p-1.5">
            {loadingDir ? (
              <div className="h-full flex items-center justify-center gap-2 text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
                <span>WSL 디렉터리를 불러오는 중...</span>
              </div>
            ) : !dirState ? (
              <div className="h-full flex items-center justify-center text-slate-400 text-center px-6">
                배포판을 선택하거나 WSL 경로를 입력한 뒤 &quot;이동&quot;을 누르십시오.
              </div>
            ) : dirState.subdirectories.length === 0 ? (
              <div className="h-full flex items-center justify-center text-slate-400">
                하위 폴더가 없습니다. 현재 폴더를 바로 워크스페이스로 추가할 수 있습니다.
              </div>
            ) : (
              <ul className="space-y-0.5">
                {dirState.subdirectories.map((entry) => (
                  <li key={entry.linuxPath}>
                    <button
                      type="button"
                      onClick={() => void browseDirectory(dirState.distro, entry.linuxPath, includeHidden)}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-left hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors"
                    >
                      <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span className="truncate flex-1 font-medium">{entry.name}</span>
                      <span className="text-[10px] font-mono opacity-45 truncate max-w-[240px]">
                        {entry.linuxPath}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* 삭제 보호 안내 */}
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 shrink-0">
            <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0" />
            <span>
              WSL 워크스페이스에서는 데이터 보호를 위해 파일·폴더 삭제 기능이 차단됩니다. (문서 읽기·편집·저장은 정상 지원)
            </span>
          </div>
        </div>

        {/* 푸터 */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 shrink-0 text-xs">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleOpenSystemDialog()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
            title="현재 WSL 경로를 기본 위치로 Windows 폴더 선택창 열기"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>탐색기로 선택</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setWslModalOpen(false)}
              className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              닫기
            </button>
            <button
              type="button"
              disabled={submitting || (!dirState && !isWslUncPath(pathInput.trim()))}
              onClick={() => void handleAddCurrent()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 text-white font-medium hover:bg-blue-700 disabled:opacity-40"
            >
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FolderPlus className="w-3.5 h-3.5" />
              )}
              <span>현재 폴더 추가</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
