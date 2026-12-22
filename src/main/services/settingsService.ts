import fs from 'fs';
import path from 'path';
import type { AppSettingsView, AppThemeId, UpdateSettingsRequest } from '@shared/types';
import { isAppThemeId } from '@shared/windowChrome';

export interface SecretCipher {
  isAvailable(): boolean;
  encrypt(plainText: string): string;
  decrypt(cipherBase64: string): string;
}

interface StoredSettingsFile {
  geminiApiKeyEncrypted?: string;
  geminiModel?: string;
  geminiSystemPrompt?: string;
  uiTheme?: AppThemeId;
}

export const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';
export const DEFAULT_GEMINI_SYSTEM_PROMPT =
  '당신은 Markdown 기술 문서 작성과 분석을 돕는 어시스턴트입니다. 한국어로 명확하고 구조화된 Markdown 형식으로 답변하십시오.';

/**
 * Gemini API 모델 식별자를 정규화하고 형식을 검증한다.
 * `models/` 접두사 중복, `:generateContent` 접미사, 전체 URL 붙여넣기, 대문자 입력을 보정한다.
 */
export function normalizeGeminiModelId(rawModel: string): string {
  let value = rawModel.trim();
  if (!value) {
    return DEFAULT_GEMINI_MODEL;
  }

  if (/^AIza[0-9A-Za-z_-]{20,}$/.test(value)) {
    throw new Error('모델 이름 입력란에 API Key가 입력되었습니다. 모델 ID(예: gemini-3.8-flash)를 입력하십시오.');
  }

  // 전체 REST URL이 붙여넣어진 경우 /models/{id} 구간 추출
  const urlMatch = value.match(/\/models\/([^/:?#]+)/i);
  if (urlMatch) {
    value = urlMatch[1];
  }

  // publishers/google/models/ 또는 중복된 models/ 접두사 제거
  value = value.replace(/^publishers\/[^/]+\/models\//i, '');
  value = value.replace(/^(models\/)+/i, '');
  // 메서드 접미사(:generateContent 등) 제거
  value = value.replace(/:[a-zA-Z]+$/, '');
  value = value.trim().toLowerCase();

  if (!/^[a-z0-9][a-z0-9.-]*$/.test(value)) {
    throw new Error(
      `유효하지 않은 Gemini 모델 ID 형식입니다("${rawModel.trim()}"). 소문자·숫자·하이픈·점으로 구성된 모델 ID(예: gemini-3.8-flash)를 입력하십시오.`
    );
  }

  if (!value.startsWith('gemini-') && !value.startsWith('gemma-') && !value.startsWith('learnlm-')) {
    throw new Error(
      `인식할 수 없는 모델 접두사입니다("${value}"). "gemini-3.8-flash", "gemini-4-hydrogen" 형식의 공식 모델 ID를 입력하거나 "사용 가능한 모델 불러오기"를 이용하십시오.`
    );
  }

  return value;
}

export function maskApiKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) {
    return `${trimmed.slice(0, 2)}****`;
  }
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}

export class SettingsService {
  private readonly settingsPath: string;
  private cached: StoredSettingsFile = {};

  constructor(
    dataDir: string,
    private readonly cipher: SecretCipher
  ) {
    this.settingsPath = path.join(path.resolve(dataDir), 'settings.json');
    this.load();
  }

  private load(): void {
    if (!fs.existsSync(this.settingsPath)) {
      this.cached = {};
      return;
    }
    try {
      const raw = fs.readFileSync(this.settingsPath, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object') {
        this.cached = parsed as StoredSettingsFile;
      }
    } catch {
      this.cached = {};
    }
  }

  private persist(): void {
    const dir = path.dirname(this.settingsPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${this.settingsPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.cached, null, 2), 'utf8');
    try {
      fs.renameSync(tmpPath, this.settingsPath);
    } catch {
      fs.copyFileSync(tmpPath, this.settingsPath);
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // 무시
      }
    }
  }

  /**
   * Main 프로세스 내부 전용: 복호화된 Gemini API Key를 반환한다.
   * Renderer 프로세스로 직접 반환해서는 안 된다.
   */
  getDecryptedGeminiApiKey(): string | null {
    const enc = this.cached.geminiApiKeyEncrypted;
    if (!enc) return null;
    if (!this.cipher.isAvailable()) {
      return null;
    }
    try {
      const plain = this.cipher.decrypt(enc).trim();
      return plain.length > 0 ? plain : null;
    } catch {
      return null;
    }
  }

  getUiTheme(): AppThemeId {
    const stored = this.cached.uiTheme;
    return stored && isAppThemeId(stored) ? stored : 'light';
  }

  setUiTheme(themeId: AppThemeId): void {
    if (!isAppThemeId(themeId) || this.cached.uiTheme === themeId) {
      return;
    }
    this.cached.uiTheme = themeId;
    this.persist();
  }

  getSettingsView(): AppSettingsView {
    const decrypted = this.getDecryptedGeminiApiKey();
    return {
      hasGeminiApiKey: Boolean(decrypted),
      geminiApiKeyMasked: decrypted ? maskApiKey(decrypted) : '',
      geminiModel: this.cached.geminiModel?.trim() || DEFAULT_GEMINI_MODEL,
      geminiSystemPrompt: this.cached.geminiSystemPrompt?.trim() || DEFAULT_GEMINI_SYSTEM_PROMPT
    };
  }

  updateSettings(req: UpdateSettingsRequest): AppSettingsView {
    if (req.geminiApiKey !== undefined) {
      if (req.geminiApiKey === null || req.geminiApiKey.trim() === '') {
        delete this.cached.geminiApiKeyEncrypted;
      } else {
        if (!this.cipher.isAvailable()) {
          throw new Error('OS 보안 암호화 저장소(safeStorage)를 사용할 수 없어 API Key를 저장할 수 없습니다.');
        }
        this.cached.geminiApiKeyEncrypted = this.cipher.encrypt(req.geminiApiKey.trim());
      }
    }

    if (typeof req.geminiModel === 'string') {
      const trimmedModel = req.geminiModel.trim();
      this.cached.geminiModel = trimmedModel
        ? normalizeGeminiModelId(trimmedModel)
        : DEFAULT_GEMINI_MODEL;
    }

    if (typeof req.geminiSystemPrompt === 'string') {
      const trimmedPrompt = req.geminiSystemPrompt.trim();
      this.cached.geminiSystemPrompt = trimmedPrompt || DEFAULT_GEMINI_SYSTEM_PROMPT;
    }

    this.persist();
    return this.getSettingsView();
  }
}
