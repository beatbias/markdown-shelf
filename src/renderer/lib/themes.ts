export type AppThemeId = 'light' | 'sepia' | 'dark' | 'nord' | 'forest';

export interface ThemePreset {
  id: AppThemeId;
  label: string;
  isDark: boolean;
  shikiTheme: 'github-light' | 'solarized-light' | 'github-dark' | 'nord' | 'vitesse-dark';
  mermaidTheme: 'default' | 'neutral' | 'dark';
  previewBg: string;
  previewAccent: string;
}

export const THEME_PRESETS: readonly ThemePreset[] = [
  {
    id: 'light',
    label: '라이트',
    isDark: false,
    shikiTheme: 'github-light',
    mermaidTheme: 'default',
    previewBg: '#ffffff',
    previewAccent: '#2563eb'
  },
  {
    id: 'sepia',
    label: '세피아',
    isDark: false,
    shikiTheme: 'solarized-light',
    mermaidTheme: 'neutral',
    previewBg: '#f8f3e8',
    previewAccent: '#b45309'
  },
  {
    id: 'dark',
    label: '다크',
    isDark: true,
    shikiTheme: 'github-dark',
    mermaidTheme: 'dark',
    previewBg: '#020617',
    previewAccent: '#3b82f6'
  },
  {
    id: 'nord',
    label: '노드',
    isDark: true,
    shikiTheme: 'nord',
    mermaidTheme: 'dark',
    previewBg: '#2e3440',
    previewAccent: '#88c0d0'
  },
  {
    id: 'forest',
    label: '포레스트',
    isDark: true,
    shikiTheme: 'vitesse-dark',
    mermaidTheme: 'dark',
    previewBg: '#0e1b18',
    previewAccent: '#34d399'
  }
];

export function isAppThemeId(value: string): value is AppThemeId {
  return THEME_PRESETS.some((preset) => preset.id === value);
}

export function getThemePreset(themeId: AppThemeId): ThemePreset {
  return THEME_PRESETS.find((preset) => preset.id === themeId) ?? THEME_PRESETS[0];
}
