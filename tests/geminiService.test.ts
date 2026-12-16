import fs from 'fs';
import os from 'os';
import path from 'path';
import { ApiError, type Model } from '@google/genai';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GeminiService, type GeminiSdkClient } from '../src/main/services/geminiService';
import {
  DEFAULT_GEMINI_MODEL,
  normalizeGeminiModelId,
  SettingsService,
  type SecretCipher
} from '../src/main/services/settingsService';

const mockCipher: SecretCipher = {
  isAvailable: () => true,
  encrypt: (plain) => Buffer.from(`enc:${plain}`, 'utf8').toString('base64'),
  decrypt: (b64) => {
    const raw = Buffer.from(b64, 'base64').toString('utf8');
    return raw.startsWith('enc:') ? raw.slice(4) : '';
  }
};

async function* asAsyncIterable(items: Model[]): AsyncIterable<Model> {
  for (const item of items) {
    yield item;
  }
}

describe('normalizeGeminiModelId & GeminiService', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'markdown-shelf-gemini-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('모델 ID 접두사 중복, 전체 URL, 메서드 접미사, 대문자를 정규화한다', () => {
    expect(normalizeGeminiModelId('')).toBe(DEFAULT_GEMINI_MODEL);
    expect(normalizeGeminiModelId('gemini-3.8-flash')).toBe('gemini-3.8-flash');
    expect(normalizeGeminiModelId('models/gemini-4-hydrogen')).toBe('gemini-4-hydrogen');
    expect(normalizeGeminiModelId('models/models/Gemini-3.8-Flash:generateContent')).toBe(
      'gemini-3.8-flash'
    );
    expect(
      normalizeGeminiModelId(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-4-neon:generateContent'
      )
    ).toBe('gemini-4-neon');
  });

  it('API Key 오입력이나 잘못된 모델 형식을 사전 차단한다', () => {
    expect(() => normalizeGeminiModelId('AIzaSyAbcdefghijklmnopqrstuvwxyz1234')).toThrow(
      /API Key가 입력되었습니다/
    );
    expect(() => normalizeGeminiModelId('2.5-flash')).toThrow(/인식할 수 없는 모델 접두사/);
    expect(() => normalizeGeminiModelId('gemini 3.8 flash')).toThrow(/유효하지 않은 Gemini 모델 ID/);
  });

  it('@google/genai SDK로 generateContent를 호출하고 오류 시 모델 안내를 반환한다', async () => {
    const settings = new SettingsService(tempDir, mockCipher);
    settings.updateSettings({
      geminiApiKey: 'AIzaSyMockKey1234567890',
      geminiModel: 'models/gemini-3.8-flash'
    });

    const generateContent = vi.fn().mockResolvedValue({
      text: '요약 결과입니다.'
    });
    const fakeClient: GeminiSdkClient = {
      models: {
        generateContent,
        list: vi.fn().mockResolvedValue(asAsyncIterable([]))
      }
    };

    const gemini = new GeminiService(settings, () => fakeClient);
    const res = await gemini.ask({
      documentTitle: '설계서',
      selectedText: '원문 내용',
      prompt: '요약해줘'
    });

    expect(res).toEqual({ text: '요약 결과입니다.', model: 'gemini-3.8-flash' });
    expect(generateContent).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'gemini-3.8-flash',
        config: expect.objectContaining({
          systemInstruction: expect.any(String)
        })
      })
    );

    generateContent.mockRejectedValueOnce(
      new ApiError({
        status: 400,
        message: JSON.stringify({
          error: {
            code: 400,
            message: '* GenerateContentRequest.model: unexpected model name format'
          }
        })
      })
    );

    await expect(
      gemini.ask({ selectedText: '', prompt: '테스트' })
    ).rejects.toThrow(/사용 가능한 모델 불러오기/);

    // replace 목적은 유사 길이 제약을, annotate 목적은 각주 부연 설명 지침을 프롬프트에 포함한다
    await gemini.ask({
      selectedText: '이 문장은 핵심 아키텍처의 데이터 흐름을 요약합니다.',
      prompt: '다듬어 주세요',
      purpose: 'replace'
    });
    const replaceCallArg = generateContent.mock.calls.at(-1)?.[0] as { contents: string };
    expect(replaceCallArg.contents).toContain('유사한 길이');

    await gemini.ask({
      selectedText: 'Transactional Outbox',
      prompt: '쉽게 설명해 주세요',
      purpose: 'annotate'
    });
    const annotateCallArg = generateContent.mock.calls.at(-1)?.[0] as { contents: string };
    expect(annotateCallArg.contents).toContain('부연 설명');
    expect(annotateCallArg.contents).toContain('인용 블록(>)으로 감싸지 말고');
  });

  it('listAvailableModels가 텍스트 생성 Gemini 모델만 필터링해 최신 세대 순으로 반환한다', async () => {
    const settings = new SettingsService(tempDir, mockCipher);
    settings.updateSettings({ geminiApiKey: 'AIzaSyMockKey1234567890' });

    const mockModels: Model[] = [
      {
        name: 'models/gemini-2.5-flash',
        displayName: 'Gemini 2.5 Flash',
        supportedActions: ['generateContent']
      },
      {
        name: 'models/gemini-embedding-2',
        displayName: 'Gemini Embedding 2',
        supportedActions: ['embedContent']
      },
      {
        name: 'models/gemini-4-hydrogen',
        displayName: 'Gemini 4 Hydrogen',
        supportedActions: ['generateContent']
      },
      {
        name: 'models/gemini-3.8-flash',
        displayName: 'Gemini 3.8 Flash',
        supportedActions: ['generateContent']
      },
      {
        name: 'models/gemini-4-live',
        displayName: 'Gemini 4 Live',
        supportedActions: ['bidiGenerateContent']
      }
    ];

    const fakeClient: GeminiSdkClient = {
      models: {
        generateContent: vi.fn(),
        list: vi.fn().mockResolvedValue(asAsyncIterable(mockModels))
      }
    };

    const gemini = new GeminiService(settings, () => fakeClient);
    const list = await gemini.listAvailableModels();

    expect(list.map((m) => m.id)).toEqual([
      'gemini-3.8-flash',
      'gemini-4-hydrogen',
      'gemini-2.5-flash'
    ]);
  });
});
