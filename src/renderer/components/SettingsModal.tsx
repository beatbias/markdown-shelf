import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Info,
  KeyRound,
  Loader2,
  Palette,
  PanelLeft,
  PanelRight,
  RefreshCw,
  RotateCcw,
  Settings,
  Sparkles,
  Trash2,
  Type,
  X,
  XCircle
} from 'lucide-react';
import type { GeminiModelOption, GeminiTestResult } from '@shared/types';
import {
  DOC_FONT_SIZE_MAX,
  DOC_FONT_SIZE_MIN,
  FONT_PRESETS,
  resolveFontFamily
} from '../lib/fonts';
import { THEME_PRESETS } from '../lib/themes';
import { getModKeyLabel, isMacPlatform } from '../lib/platform';
import {
  CONTENT_WIDTH_CONFIG,
  useAppStore,
  type ContentWidthMode,
  type SettingsSectionId
} from '../store/useAppStore';

const MODEL_PRESETS: Array<{ id: string; label: string }> = [
  { id: 'gemini-3.8-flash', label: 'gemini-3.8-flash (기본)' },
  { id: 'gemini-4-hydrogen', label: 'gemini-4-hydrogen' },
  { id: 'gemini-4-neon', label: 'gemini-4-neon' },
  { id: 'gemini-4-carbon', label: 'gemini-4-carbon' },
  { id: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite' },
  { id: 'gemini-2.5-flash', label: 'gemini-2.5-flash' }
];

interface NavGroupItem {
  id: SettingsSectionId;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_GROUPS: readonly NavGroupItem[] = [
  {
    id: 'appearance',
    label: '화면 및 테마',
    description: '색상 테마, 문서 표시 너비, 좌우 패널 레이아웃을 조정합니다.',
    icon: Palette
  },
  {
    id: 'typography',
    label: '폰트 및 읽기',
    description: 'UI 글꼴과 문서 본문 글꼴(기본 Pretendard), 본문 글자 크기를 각각 설정합니다.',
    icon: Type
  },
  {
    id: 'gemini',
    label: 'Gemini AI',
    description: 'API Key 암호화 저장, 모델 선택, 시스템 지침 및 연결 테스트를 관리합니다.',
    icon: Sparkles
  },
  {
    id: 'about',
    label: '프로그램 정보',
    description: '버전, 실행 모드, 데이터 저장 경로 및 주요 단축키를 확인합니다.',
    icon: Info
  }
];

function buildShortcuts(platform?: string | null): Array<{ keys: string; desc: string }> {
  const mod = getModKeyLabel(platform);
  const isMac = isMacPlatform(platform);
  return [
    { keys: `${mod} + S`, desc: '활성 문서 저장' },
    { keys: `${mod} + E`, desc: '뷰어 / 분할 편집 / 편집 모드 순환' },
    { keys: `${mod} + K`, desc: '문서 검색창 포커스' },
    { keys: `${mod} + B`, desc: '좌측 탐색 패널 토글' },
    { keys: `${mod} + \\`, desc: '우측 목차·책갈피 패널 토글' },
    { keys: `${mod} + W`, desc: '현재 문서 탭 닫기' },
    {
      keys: isMac ? 'Ctrl + Tab / Cmd + Shift + [ · ]' : 'Ctrl + Tab',
      desc: '다음 / 이전 문서 탭 전환'
    }
  ];
}

export const SettingsModal: React.FC = () => {
  const {
    settingsModalOpen,
    setSettingsModalOpen,
    settingsModalSection,
    setSettingsModalSection,
    settings,
    loadSettings,
    updateSettings,
    theme,
    setTheme,
    contentWidthMode,
    setContentWidthMode,
    leftPanelVisible,
    rightPanelVisible,
    toggleLeftPanel,
    toggleRightPanel,
    resetLeftPanelWidth,
    resetRightPanelWidth,
    fontPreset,
    setFontPreset,
    customFontFamily,
    setCustomFontFamily,
    docFontSize,
    setDocFontSize,
    uiFontPreset,
    setUiFontPreset,
    uiCustomFontFamily,
    setUiCustomFontFamily,
    runtimeInfo
  } = useAppStore();

  const [apiKeyInput, setApiKeyInput] = useState('');
  const [modelInput, setModelInput] = useState('gemini-3.8-flash');
  const [systemPromptInput, setSystemPromptInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<GeminiTestResult | null>(null);
  const [availableModels, setAvailableModels] = useState<GeminiModelOption[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [copiedPath, setCopiedPath] = useState(false);

  useEffect(() => {
    if (!settingsModalOpen) return;
    setTestResult(null);
    setModelsError(null);
    setApiKeyInput('');
    setCopiedPath(false);
    void loadSettings();
  }, [settingsModalOpen, loadSettings]);

  useEffect(() => {
    if (!settings) return;
    setModelInput(settings.geminiModel);
    setSystemPromptInput(settings.geminiSystemPrompt);
  }, [settings]);

  useEffect(() => {
    if (!settingsModalOpen) return;
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setSettingsModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsModalOpen, setSettingsModalOpen]);

  if (!settingsModalOpen) {
    return null;
  }

  const persistCurrentInputs = async (): Promise<{ ok: boolean; error?: string }> => {
    const res = await updateSettings({
      geminiApiKey: apiKeyInput.trim() ? apiKeyInput.trim() : undefined,
      geminiModel: modelInput.trim(),
      geminiSystemPrompt: systemPromptInput.trim()
    });
    if (res.ok) {
      setApiKeyInput('');
    }
    return res;
  };

  const handleSaveAiSettings = async (): Promise<void> => {
    setSaving(true);
    setTestResult(null);
    try {
      const res = await persistCurrentInputs();
      if (!res.ok && res.error) {
        setTestResult({ ok: false, message: res.error });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleClearApiKey = async (): Promise<void> => {
    setSaving(true);
    setTestResult(null);
    setAvailableModels([]);
    setModelsError(null);
    try {
      await updateSettings({ geminiApiKey: '' });
      setApiKeyInput('');
    } finally {
      setSaving(false);
    }
  };

  const handleFetchModels = async (): Promise<void> => {
    setLoadingModels(true);
    setModelsError(null);
    try {
      if (apiKeyInput.trim()) {
        const saved = await updateSettings({ geminiApiKey: apiKeyInput.trim() });
        if (!saved.ok) {
          setModelsError(saved.error ?? 'API Key 저장에 실패했습니다.');
          return;
        }
        setApiKeyInput('');
      }
      const list = await window.mdApi.listGeminiModels();
      setAvailableModels(list);
      if (list.length === 0) {
        setModelsError('조회된 generateContent 지원 모델이 없습니다.');
      } else if (!list.some((m) => m.id === modelInput.trim())) {
        setModelInput(list[0].id);
      }
    } catch (err) {
      setModelsError(err instanceof Error ? err.message : '모델 목록 조회에 실패했습니다.');
    } finally {
      setLoadingModels(false);
    }
  };

  const handleTestConnection = async (): Promise<void> => {
    setTesting(true);
    setTestResult(null);
    try {
      if (
        apiKeyInput.trim() ||
        modelInput.trim() !== settings?.geminiModel ||
        systemPromptInput.trim() !== settings?.geminiSystemPrompt
      ) {
        const saved = await persistCurrentInputs();
        if (!saved.ok) {
          setTestResult({ ok: false, message: saved.error ?? '설정 저장에 실패했습니다.' });
          return;
        }
      }
      const res = await window.mdApi.testGeminiConnection();
      setTestResult(res);
    } finally {
      setTesting(false);
    }
  };

  const handleCopyDataDir = async (): Promise<void> => {
    if (!runtimeInfo?.dataDir) return;
    await navigator.clipboard.writeText(runtimeInfo.dataDir);
    setCopiedPath(true);
    setTimeout(() => setCopiedPath(false), 1500);
  };

  const widthModes: ContentWidthMode[] = ['narrow', 'standard', 'wide', 'full'];
  const canCallApi = Boolean(settings?.hasGeminiApiKey || apiKeyInput.trim());
  const hasUnsavedAiChanges = Boolean(
    apiKeyInput.trim() ||
      (settings &&
        (modelInput.trim() !== settings.geminiModel ||
          systemPromptInput.trim() !== settings.geminiSystemPrompt))
  );

  const activeGroup =
    NAV_GROUPS.find((g) => g.id === settingsModalSection) ?? NAV_GROUPS[0];
  const isMac = isMacPlatform(runtimeInfo?.platform);
  const shortcuts = buildShortcuts(runtimeInfo?.platform);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="환경 설정"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          setSettingsModalOpen(false);
        }
      }}
    >
      <div className="w-full max-w-4xl h-[620px] max-h-[86vh] flex flex-col rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        {/* 상단 타이틀 바 */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-sm font-semibold">환경 설정</h2>
          </div>
          <button
            type="button"
            onClick={() => setSettingsModalOpen(false)}
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
            title="닫기 (Esc)"
            aria-label="닫기"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 본문 2단 레이아웃: 좌측 그룹 메뉴 + 우측 상세 패널 */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* 좌측 설정 그룹 사이드바 */}
          <nav
            aria-label="환경 설정 그룹"
            className="w-52 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-2.5 flex flex-col justify-between select-none"
          >
            <div className="space-y-1">
              {NAV_GROUPS.map((group) => {
                const Icon = group.icon;
                const isActive = group.id === settingsModalSection;
                return (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => setSettingsModalSection(group.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors text-left ${
                      isActive
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/80'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-white' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      />
                      <span className="truncate">{group.label}</span>
                    </span>
                    {group.id === 'gemini' && (
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          settings?.hasGeminiApiKey
                            ? isActive
                              ? 'bg-emerald-300'
                              : 'bg-emerald-500'
                            : isActive
                              ? 'bg-white/40'
                              : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                        title={settings?.hasGeminiApiKey ? 'API Key 등록됨' : 'API Key 미등록'}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {runtimeInfo && (
              <div className="px-2.5 pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-400">
                <div>Markdown Shelf v{runtimeInfo.version}</div>
                <div>{runtimeInfo.isPortable ? 'Portable 모드' : '설치 모드'}</div>
              </div>
            )}
          </nav>

          {/* 우측 상세 설정 패널 */}
          <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
            {/* 선택된 그룹 헤더 */}
            <div className="px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800/80 shrink-0">
              <h3 className="text-sm font-semibold">{activeGroup.label}</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {activeGroup.description}
              </p>
            </div>

            {/* 선택된 그룹 본문 */}
            <div className="flex-1 overflow-y-auto p-5 space-y-6 text-xs">
              {settingsModalSection === 'appearance' && (
                <>
                  <section className="space-y-2.5">
                    <div className="font-semibold text-slate-800 dark:text-slate-200">색상 테마</div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {THEME_PRESETS.map((preset) => {
                        const selected = theme === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => setTheme(preset.id)}
                            className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg border text-left transition-colors ${
                              selected
                                ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 ring-1 ring-blue-600'
                                : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                            }`}
                          >
                            <span
                              className="w-7 h-7 rounded-md border border-slate-300 dark:border-slate-600 shrink-0 flex items-end justify-end p-1"
                              style={{ backgroundColor: preset.previewBg }}
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-full"
                                style={{ backgroundColor: preset.previewAccent }}
                              />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold text-xs truncate">{preset.label}</div>
                              <div className="text-[10px] opacity-60">
                                {preset.isDark ? '다크 계열' : '라이트 계열'}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  <section className="space-y-2.5">
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      문서 표시 너비
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {widthModes.map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setContentWidthMode(mode)}
                          className={`py-2.5 px-2.5 rounded-lg border text-xs font-medium transition-colors ${
                            contentWidthMode === mode
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          {CONTENT_WIDTH_CONFIG[mode].label}
                        </button>
                      ))}
                    </div>
                  </section>

                  <section className="space-y-2.5">
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      패널 레이아웃
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                        <div className="flex items-center gap-2">
                          <PanelLeft className="w-4 h-4 opacity-70" />
                          <span>좌측 탐색 패널</span>
                        </div>
                        <button
                          type="button"
                          onClick={toggleLeftPanel}
                          className={`px-2.5 py-1 rounded text-[11px] font-medium border ${
                            leftPanelVisible
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {leftPanelVisible ? '표시 중' : '숨김'}
                        </button>
                      </div>
                      <div className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                        <div className="flex items-center gap-2">
                          <PanelRight className="w-4 h-4 opacity-70" />
                          <span>우측 목차·책갈피 패널</span>
                        </div>
                        <button
                          type="button"
                          onClick={toggleRightPanel}
                          className={`px-2.5 py-1 rounded text-[11px] font-medium border ${
                            rightPanelVisible
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {rightPanelVisible ? '표시 중' : '숨김'}
                        </button>
                      </div>
                    </div>
                    <div>
                      <button
                        type="button"
                        onClick={() => {
                          resetLeftPanelWidth();
                          resetRightPanelWidth();
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px]"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>좌우 패널 너비 기본값 복원</span>
                      </button>
                    </div>
                  </section>
                </>
              )}

              {settingsModalSection === 'typography' && (
                <>
                  <section className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          UI 글꼴 (메뉴 · 탐색기 · 탭 · 패널)
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          문서 본문을 제외한 프로그램 인터페이스 전체에 적용됩니다.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setUiFontPreset(fontPreset);
                          setUiCustomFontFamily(customFontFamily);
                        }}
                        className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                      >
                        문서 글꼴과 동일하게
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {FONT_PRESETS.map((preset) => (
                        <button
                          key={`ui-${preset.id}`}
                          type="button"
                          onClick={() => setUiFontPreset(preset.id)}
                          style={{ fontFamily: preset.cssFamily }}
                          className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                            uiFontPreset === preset.id
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          <div className="text-xs font-semibold truncate">{preset.label}</div>
                          <div
                            className={`text-[10px] truncate mt-0.5 ${
                              uiFontPreset === preset.id ? 'text-blue-100' : 'opacity-65'
                            }`}
                          >
                            {preset.description}
                          </div>
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setUiFontPreset('custom')}
                        className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                          uiFontPreset === 'custom'
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <div className="text-xs font-semibold">사용자 지정 폰트</div>
                        <div
                          className={`text-[10px] truncate mt-0.5 ${
                            uiFontPreset === 'custom' ? 'text-blue-100' : 'opacity-65'
                          }`}
                        >
                          OS 설치 폰트 직접 입력
                        </div>
                      </button>
                    </div>

                    {uiFontPreset === 'custom' && (
                      <div className="pt-1 space-y-1">
                        <input
                          type="text"
                          value={uiCustomFontFamily}
                          onChange={(e) => setUiCustomFontFamily(e.target.value)}
                          placeholder="예: Malgun Gothic, Wanted Sans, Spoqa Han Sans Neo"
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                        />
                      </div>
                    )}
                  </section>

                  <hr className="border-slate-200 dark:border-slate-800" />

                  <section className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          문서 본문 글꼴
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Markdown 렌더링 뷰어 본문·표·부연 설명에 적용됩니다.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setFontPreset(uiFontPreset);
                          setCustomFontFamily(uiCustomFontFamily);
                        }}
                        className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                      >
                        UI 글꼴과 동일하게
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {FONT_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setFontPreset(preset.id)}
                          style={{ fontFamily: preset.cssFamily }}
                          className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                            fontPreset === preset.id
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          <div className="text-xs font-semibold truncate">{preset.label}</div>
                          <div
                            className={`text-[10px] truncate mt-0.5 ${
                              fontPreset === preset.id ? 'text-blue-100' : 'opacity-65'
                            }`}
                          >
                            {preset.description}
                          </div>
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setFontPreset('custom')}
                        className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                          fontPreset === 'custom'
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <div className="text-xs font-semibold">사용자 지정 폰트</div>
                        <div
                          className={`text-[10px] truncate mt-0.5 ${
                            fontPreset === 'custom' ? 'text-blue-100' : 'opacity-65'
                          }`}
                        >
                          OS에 설치된 폰트명 직접 입력
                        </div>
                      </button>
                    </div>

                    {fontPreset === 'custom' && (
                      <div className="pt-1 space-y-1">
                        <input
                          type="text"
                          value={customFontFamily}
                          onChange={(e) => setCustomFontFamily(e.target.value)}
                          placeholder="예: Wanted Sans, Spoqa Han Sans Neo, D2Coding"
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                        />
                        <p className="text-[11px] text-slate-400">
                          시스템에 설치된 정확한 글꼴 이름을 입력하십시오. 쉼표(,)로 대체 글꼴을
                          지정할 수 있습니다.
                        </p>
                      </div>
                    )}
                  </section>

                  <section className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        문서 본문 글자 크기
                      </span>
                      <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                        {docFontSize}px
                      </span>
                    </div>
                    <div className="flex items-center gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                      <span className="text-[11px] opacity-60">{DOC_FONT_SIZE_MIN}px</span>
                      <input
                        type="range"
                        min={DOC_FONT_SIZE_MIN}
                        max={DOC_FONT_SIZE_MAX}
                        step={1}
                        value={docFontSize}
                        onChange={(e) => setDocFontSize(Number(e.target.value))}
                        className="flex-1 accent-blue-600 cursor-pointer"
                      />
                      <span className="text-[11px] opacity-60">{DOC_FONT_SIZE_MAX}px</span>
                      <button
                        type="button"
                        onClick={() => setDocFontSize(15)}
                        className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        기본값 (15px)
                      </button>
                    </div>
                  </section>

                  <section className="space-y-1.5">
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      실시간 미리보기 (문서 본문)
                    </div>
                    <div
                      style={{
                        fontFamily: resolveFontFamily(fontPreset, customFontFamily),
                        fontSize: `${docFontSize}px`
                      }}
                      className="p-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 leading-relaxed space-y-1"
                    >
                      <div className="font-bold">Markdown Shelf 문서 타이포그래피 미리보기 (2026)</div>
                      <div className="mt-0.5">
                        선택한 글꼴과 글자 크기가 본문·표·부연 설명 카드에 즉시 적용됩니다.
                      </div>
                      <div className="text-slate-600 dark:text-slate-300 text-[0.9em]">
                        ABCDEFGHIJKLM abcdefghijklm 0123456789 — 가나다라마바사
                      </div>
                    </div>
                  </section>
                </>
              )}

              {settingsModalSection === 'gemini' && (
                <form
                  id="gemini-settings-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSaveAiSettings();
                  }}
                  className="space-y-4"
                >
                  <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                    <div className="flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span className="font-semibold">API Key 등록 상태</span>
                    </div>
                    {settings?.hasGeminiApiKey ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300">
                        등록됨 ({settings.geminiApiKeyMasked})
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                        미등록
                      </span>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-medium text-slate-700 dark:text-slate-300">
                      {isMac
                        ? 'Gemini API Key (macOS Keychain으로 암호화 저장)'
                        : 'Gemini API Key (OS 보안 저장소로 암호화 저장)'}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="password"
                        value={apiKeyInput}
                        onChange={(e) => setApiKeyInput(e.target.value)}
                        placeholder={
                          settings?.hasGeminiApiKey
                            ? '새 키를 입력하면 기존 키를 교체합니다'
                            : 'AIza... 형식의 Google AI Studio API Key 입력'
                        }
                        autoComplete="off"
                        className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                      {settings?.hasGeminiApiKey && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleClearApiKey()}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                          title="저장된 API Key 삭제"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>삭제</span>
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {isMac
                        ? 'API Key는 렌더러(localStorage)에 저장되지 않으며, 메인 프로세스에서 macOS Keychain(safeStorage)으로 암호화해 관리합니다.'
                        : 'API Key는 렌더러(localStorage)에 저장되지 않으며, 메인 프로세스에서 OS 보안 저장소(Windows DPAPI 등)로 암호화해 관리합니다.'}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="font-medium text-slate-700 dark:text-slate-300">
                        기본 Gemini 모델 ID
                      </label>
                      <button
                        type="button"
                        disabled={loadingModels || !canCallApi}
                        onClick={() => void handleFetchModels()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 text-[11px]"
                        title="등록된 API Key로 현재 계정에서 사용 가능한 모델 목록 조회"
                      >
                        <RefreshCw className={`w-3 h-3 ${loadingModels ? 'animate-spin' : ''}`} />
                        <span>
                          {loadingModels ? '목록 조회 중...' : '사용 가능한 모델 불러오기'}
                        </span>
                      </button>
                    </div>

                    <input
                      type="text"
                      value={modelInput}
                      onChange={(e) => setModelInput(e.target.value)}
                      placeholder="gemini-3.8-flash"
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                    />

                    <div className="flex flex-wrap gap-1.5">
                      {MODEL_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setModelInput(preset.id)}
                          className={`px-2 py-1 rounded-md text-[11px] font-mono border ${
                            modelInput.trim().toLowerCase() === preset.id
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    {availableModels.length > 0 && (
                      <div className="space-y-1">
                        <label className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                          내 API Key에서 사용 가능한 모델 ({availableModels.length}개)
                        </label>
                        <select
                          value={
                            availableModels.some((m) => m.id === modelInput.trim())
                              ? modelInput.trim()
                              : ''
                          }
                          onChange={(e) => {
                            if (e.target.value) {
                              setModelInput(e.target.value);
                            }
                          }}
                          className="w-full px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-800 font-mono text-xs"
                        >
                          <option value="">-- 조회된 모델에서 선택 --</option>
                          {availableModels.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.id} ({m.displayName})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {modelsError && (
                      <div className="p-2.5 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-[11px] whitespace-pre-wrap break-words">
                        {modelsError}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-medium text-slate-700 dark:text-slate-300">
                      기본 시스템 지침 (System Instruction)
                    </label>
                    <textarea
                      rows={3}
                      value={systemPromptInput}
                      onChange={(e) => setSystemPromptInput(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 resize-y"
                    />
                  </div>

                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={testing || !canCallApi}
                      onClick={() => void handleTestConnection()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                    >
                      {testing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>API 연결 테스트</span>
                    </button>

                    {testResult && (
                      <div
                        className={`flex items-start gap-1.5 p-2.5 rounded-lg border text-[11px] leading-relaxed whitespace-pre-wrap break-words ${
                          testResult.ok
                            ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                            : 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                        }`}
                      >
                        {testResult.ok ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        )}
                        <span>{testResult.message}</span>
                      </div>
                    )}
                  </div>
                </form>
              )}

              {settingsModalSection === 'about' && (
                <>
                  <section className="space-y-2.5">
                    <div className="font-semibold text-slate-800 dark:text-slate-200">실행 환경</div>
                    <div className="rounded-lg border border-slate-200 dark:border-slate-700 divide-y divide-slate-200 dark:divide-slate-800">
                      <div className="flex items-center justify-between px-3.5 py-2.5">
                        <span className="text-slate-500 dark:text-slate-400">애플리케이션</span>
                        <span className="font-semibold">
                          Markdown Shelf v{runtimeInfo?.version ?? '1.0.0'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between px-3.5 py-2.5">
                        <span className="text-slate-500 dark:text-slate-400">실행 모드</span>
                        <span>{runtimeInfo?.isPortable ? 'Portable 모드' : '설치 모드'}</span>
                      </div>
                      <div className="px-3.5 py-2.5 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 dark:text-slate-400">데이터 저장 경로</span>
                          {runtimeInfo?.dataDir && (
                            <button
                              type="button"
                              onClick={() => void handleCopyDataDir()}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px]"
                            >
                              {copiedPath ? (
                                <Check className="w-3 h-3 text-emerald-500" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedPath ? '복사됨' : '경로 복사'}</span>
                            </button>
                          )}
                        </div>
                        <div className="font-mono text-[11px] break-all p-2 rounded bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                          {runtimeInfo?.dataDir ?? '-'}
                        </div>
                      </div>
                    </div>
                  </section>

                  <section className="space-y-2.5">
                    <div className="font-semibold text-slate-800 dark:text-slate-200">주요 단축키</div>
                    <div className="rounded-lg border border-slate-200 dark:border-slate-700 divide-y divide-slate-200 dark:divide-slate-800">
                      {shortcuts.map((item) => (
                        <div
                          key={item.keys}
                          className="flex items-center justify-between px-3.5 py-2"
                        >
                          <span className="text-slate-600 dark:text-slate-300">{item.desc}</span>
                          <kbd className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono text-[11px]">
                            {item.keys}
                          </kbd>
                        </div>
                      ))}
                    </div>
                  </section>
                </>
              )}
            </div>

            {/* 우측 하단 푸터 */}
            <div className="flex items-center justify-between gap-2 px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 shrink-0 text-xs">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {settingsModalSection === 'gemini' || hasUnsavedAiChanges
                  ? hasUnsavedAiChanges
                    ? '저장되지 않은 Gemini AI 설정 변경사항이 있습니다.'
                    : 'Gemini AI 설정은 저장 버튼을 눌러 반영합니다.'
                  : '테마·폰트·레이아웃 설정은 선택 즉시 적용됩니다.'}
              </span>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSettingsModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  닫기
                </button>
                {(settingsModalSection === 'gemini' || hasUnsavedAiChanges) && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveAiSettings()}
                    className="px-4 py-1.5 rounded-lg bg-blue-600 text-white font-medium hover:bg-blue-700 disabled:opacity-40"
                  >
                    {saving ? '저장 중...' : 'AI 설정 저장'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
