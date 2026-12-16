import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

const PRESET_COLORS = ['#2563eb', '#16a34a', '#dc2626', '#d97706', '#7c3aed', '#0891b2', '#475569'];

export const CategoryManagerModal: React.FC = () => {
  const {
    categoryModalOpen,
    setCategoryModalOpen,
    categories,
    createCategory,
    deleteCategory
  } = useAppStore();

  const [name, setName] = useState('');
  const [color, setColor] = useState(PRESET_COLORS[0]);

  if (!categoryModalOpen) {
    return null;
  }

  const handleCreate = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!name.trim()) return;
    await createCategory(name.trim(), null, color);
    setName('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold">카테고리 관리</h2>
          <button
            type="button"
            onClick={() => setCategoryModalOpen(false)}
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-2.5">
            <div className="flex gap-2">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="새 카테고리 이름"
                className="flex-1 px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded bg-blue-600 text-white hover:bg-blue-700"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>추가</span>
              </button>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500">색상:</span>
              {PRESET_COLORS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setColor(preset)}
                  style={{ backgroundColor: preset }}
                  className={`w-5 h-5 rounded-full ${
                    color === preset ? 'ring-2 ring-offset-2 ring-blue-500' : ''
                  }`}
                />
              ))}
            </div>
          </form>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-3 max-h-60 overflow-y-auto space-y-1.5">
            {categories.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-4">등록된 카테고리가 없습니다.</p>
            ) : (
              categories.map((cat) => (
                <div
                  key={cat.id}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded bg-slate-50 dark:bg-slate-800/70 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: cat.color }}
                    />
                    <span>{cat.name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void deleteCategory(cat.id)}
                    className="p-1 rounded text-red-600 hover:bg-red-100 dark:hover:bg-red-900/40"
                    title="카테고리 삭제"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
