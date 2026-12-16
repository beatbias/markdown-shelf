import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { maskApiKey, SettingsService, type SecretCipher } from '../src/main/services/settingsService';

const mockCipher: SecretCipher = {
  isAvailable: () => true,
  encrypt: (plain) => Buffer.from(`enc:${plain}`, 'utf8').toString('base64'),
  decrypt: (b64) => {
    const raw = Buffer.from(b64, 'base64').toString('utf8');
    return raw.startsWith('enc:') ? raw.slice(4) : '';
  }
};

describe('SettingsService', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'markdown-shelf-settings-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('API Key를 암호화 저장하고 Renderer 뷰에는 마스킹된 값만 노출한다', () => {
    const svc = new SettingsService(tempDir, mockCipher);
    expect(svc.getSettingsView().hasGeminiApiKey).toBe(false);

    const updated = svc.updateSettings({
      geminiApiKey: 'AIzaSyTestSecretKey9876',
      geminiModel: 'gemini-2.5-pro'
    });

    expect(updated.hasGeminiApiKey).toBe(true);
    expect(updated.geminiApiKeyMasked).toBe('AIza...9876');
    expect(updated.geminiModel).toBe('gemini-2.5-pro');

    // 디스크 파일에 평문 키가 기록되지 않았는지 확인
    const storedRaw = fs.readFileSync(path.join(tempDir, 'settings.json'), 'utf8');
    expect(storedRaw).not.toContain('AIzaSyTestSecretKey9876');

    // 재로드 시 복호화 및 삭제 동작 검증
    const reloaded = new SettingsService(tempDir, mockCipher);
    expect(reloaded.getDecryptedGeminiApiKey()).toBe('AIzaSyTestSecretKey9876');

    const cleared = reloaded.updateSettings({ geminiApiKey: '' });
    expect(cleared.hasGeminiApiKey).toBe(false);
    expect(reloaded.getDecryptedGeminiApiKey()).toBeNull();
  });

  it('maskApiKey가 짧은 키와 일반 키를 안전하게 마스킹한다', () => {
    expect(maskApiKey('AIza1234567890')).toBe('AIza...7890');
    expect(maskApiKey('short')).toBe('sh****');
    expect(maskApiKey('')).toBe('');
  });
});
