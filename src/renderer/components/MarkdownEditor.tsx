import React, { useEffect, useRef } from 'react';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, highlightActiveLine } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { oneDark } from '@codemirror/theme-one-dark';
import { AlertTriangle } from 'lucide-react';
import { getThemePreset } from '../lib/themes';
import { useAppStore } from '../store/useAppStore';

interface MarkdownEditorProps {
  tabId: string;
  value: string;
  onChange: (value: string) => void;
  onSave: () => void;
}

function toLf(text: string): string {
  return text.replace(/\r\n/g, '\n');
}

export const MarkdownEditor: React.FC<MarkdownEditorProps> = ({
  tabId,
  value,
  onChange,
  onSave
}) => {
  const { theme, hasExternalConflict, reloadActiveDocument, dismissExternalConflict } =
    useAppStore();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const isSyncingFromPropRef = useRef(false);
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);

  onChangeRef.current = onChange;
  onSaveRef.current = onSave;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const extensions = [
      lineNumbers(),
      highlightActiveLine(),
      history(),
      markdown(),
      EditorView.lineWrapping,
      keymap.of([
        ...defaultKeymap,
        ...historyKeymap,
        {
          key: 'Mod-s',
          run: () => {
            onSaveRef.current();
            return true;
          }
        }
      ]),
      EditorView.updateListener.of((update) => {
        if (update.docChanged && !isSyncingFromPropRef.current) {
          onChangeRef.current(update.state.doc.toString());
        }
      }),
      EditorView.theme({
        '&': { height: '100%', fontSize: '13.5px' },
        '.cm-scroller': {
          overflow: 'auto',
          fontFamily: '"SF Mono", Menlo, Monaco, Consolas, "Cascadia Code", monospace',
          lineHeight: '1.6'
        }
      })
    ];

    if (getThemePreset(theme).isDark) {
      extensions.push(oneDark);
    }

    const state = EditorState.create({
      doc: toLf(value),
      extensions
    });

    const view = new EditorView({
      state,
      parent: host
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, tabId]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    const normalizedValue = toLf(value);
    if (current !== normalizedValue) {
      isSyncingFromPropRef.current = true;
      try {
        view.dispatch({
          changes: { from: 0, to: current.length, insert: normalizedValue }
        });
      } finally {
        isSyncingFromPropRef.current = false;
      }
    }
  }, [value]);

  return (
    <div className="h-full flex flex-col border-r border-slate-200 dark:border-slate-800 app-surface-main">
      {hasExternalConflict && (
        <div className="px-3 py-2 bg-amber-50 dark:bg-amber-950/70 border-b border-amber-300 dark:border-amber-800 flex items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>외부 프로그램에서 이 파일이 수정되었습니다.</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void reloadActiveDocument()}
              className="px-2 py-0.5 rounded bg-amber-600 text-white hover:bg-amber-700"
            >
              디스크에서 다시 불러오기
            </button>
            <button
              type="button"
              onClick={dismissExternalConflict}
              className="px-2 py-0.5 rounded border border-amber-400 hover:bg-amber-100 dark:hover:bg-amber-900"
            >
              현재 내용 유지
            </button>
          </div>
        </div>
      )}
      <div ref={hostRef} className="flex-1 min-h-0 overflow-hidden" />
    </div>
  );
};
