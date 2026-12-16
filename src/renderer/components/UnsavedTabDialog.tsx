import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export const UnsavedTabDialog: React.FC = () => {
  const { pendingCloseTabIds, tabs, confirmClosePendingTabs, cancelClosePendingTabs } =
    useAppStore();

  if (pendingCloseTabIds.length === 0) {
    return null;
  }

  const pendingTabs = tabs.filter((t) => pendingCloseTabIds.includes(t.id));

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="미저장 변경사항 확인"
    >
      <div className="w-full max-w-md rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
          <h2 className="text-sm font-semibold">저장되지 않은 변경사항이 있습니다</h2>
        </div>

        <div className="p-4 space-y-3 text-xs">
          <p className="text-slate-600 dark:text-slate-300">
            아래 문서에 저장되지 않은 편집 내용이 있습니다. 탭을 닫기 전에 저장하시겠습니까?
          </p>
          <ul className="max-h-36 overflow-y-auto rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2 space-y-1">
            {pendingTabs.map((tab) => (
              <li key={tab.id} className="truncate text-slate-700 dark:text-slate-200">
                • {tab.document.metadata.title}{' '}
                <span className="text-slate-400">({tab.document.metadata.relativePath})</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
          <button
            type="button"
            onClick={cancelClosePendingTabs}
            className="px-3 py-1.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            취소
          </button>
          <button
            type="button"
            onClick={() => void confirmClosePendingTabs(false)}
            className="px-3 py-1.5 text-xs font-medium rounded border border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
          >
            저장 안 함
          </button>
          <button
            type="button"
            onClick={() => void confirmClosePendingTabs(true)}
            className="px-3.5 py-1.5 text-xs font-medium rounded bg-blue-600 text-white hover:bg-blue-700"
          >
            저장 후 닫기
          </button>
        </div>
      </div>
    </div>
  );
};
