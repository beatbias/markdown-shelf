import { ApiError, GoogleGenAI, type Model } from '@google/genai';
import type {
  GeminiAskRequest,
  GeminiAskResponse,
  GeminiModelOption,
  GeminiTestResult
} from '@shared/types';
import { normalizeGeminiModelId, SettingsService } from './settingsService';

const REQUEST_TIMEOUT_MS = 60_000;
const MAX_LISTED_MODELS = 200;

export interface GeminiSdkClient {
  models: {
    generateContent(params: {
      model: string;
      contents: string;
      config?: {
        systemInstruction?: string;
      };
    }): Promise<{
      text?: string;
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>;
        };
        finishReason?: string;
      }>;
    }>;
    list(params?: { config?: { pageSize?: number } }): Promise<AsyncIterable<Model>>;
  };
}

export type GeminiClientFactory = (apiKey: string) => GeminiSdkClient;

const defaultClientFactory: GeminiClientFactory = (apiKey) =>
  new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: REQUEST_TIMEOUT_MS
    }
  });

function extractApiErrorMessage(rawMessage: string): string {
  const trimmed = rawMessage.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: { message?: string } };
      if (parsed.error?.message) {
        return parsed.error.message;
      }
    } catch {
      // JSON 파싱 불가 시 원문 유지
    }
  }
  return trimmed;
}

function formatGeminiError(err: unknown, model?: string): Error {
  if (err instanceof ApiError) {
    const detail = extractApiErrorMessage(err.message);
    const modelHint =
      err.status === 404 ||
      /unexpected model name format|not found|is not supported/i.test(detail)
        ? ' 설정에서 "사용 가능한 모델 불러오기"를 눌러 현재 API Key에서 지원하는 모델 ID를 선택해 주십시오.'
        : '';
    const modelLabel = model ? ` [모델: ${model}]` : '';
    return new Error(`Gemini API 오류 (HTTP ${err.status})${modelLabel}: ${detail}${modelHint}`);
  }

  if (err instanceof Error) {
    if (err.name === 'AbortError' || /timeout|aborted/i.test(err.message)) {
      return new Error('Gemini API 요청 시간이 초과되었습니다 (60초).');
    }
    return err;
  }

  return new Error('Gemini API 호출 중 알 수 없는 오류가 발생했습니다.');
}

function scoreModelPriority(modelId: string): number {
  if (modelId === 'gemini-3.8-flash') return 100;
  if (modelId === 'gemini-4-hydrogen') return 98;
  if (modelId === 'gemini-4-neon') return 96;
  if (modelId === 'gemini-4-carbon') return 94;
  if (modelId.startsWith('gemini-4')) return 90;
  if (modelId.startsWith('gemini-3.8')) return 85;
  if (modelId.startsWith('gemini-3.6')) return 80;
  if (modelId.startsWith('gemini-3.5')) return 75;
  if (modelId.startsWith('gemini-3')) return 70;
  if (modelId.startsWith('gemini-2.5')) return 60;
  if (modelId.startsWith('gemini-2')) return 50;
  return 10;
}

function isTextGenerationModel(model: Model, id: string): boolean {
  const lowerId = id.toLowerCase();
  if (!lowerId.startsWith('gemini-')) {
    return false;
  }
  if (/(embedding|imagen|veo|tts|transcribe|live|aqa|decision|image|nano-banana)/i.test(lowerId)) {
    return false;
  }
  if (Array.isArray(model.supportedActions) && model.supportedActions.length > 0) {
    return model.supportedActions.includes('generateContent');
  }
  return true;
}

export class GeminiService {
  constructor(
    private readonly settings: SettingsService,
    private readonly clientFactory: GeminiClientFactory = defaultClientFactory
  ) {}

  private requireClient(): GeminiSdkClient {
    const apiKey = this.settings.getDecryptedGeminiApiKey();
    if (!apiKey) {
      throw new Error('Gemini API Key가 설정되지 않았습니다. 설정에서 API Key를 먼저 등록해 주십시오.');
    }
    return this.clientFactory(apiKey);
  }

  async ask(req: GeminiAskRequest): Promise<GeminiAskResponse> {
    const client = this.requireClient();
    const view = this.settings.getSettingsView();
    const model = normalizeGeminiModelId(req.modelOverride?.trim() || view.geminiModel);

    const userPromptParts: string[] = [];
    if (req.documentTitle) {
      userPromptParts.push(`[문서 제목] ${req.documentTitle}`);
    }
    const cleanSelected = req.selectedText.trim();
    if (cleanSelected) {
      userPromptParts.push(`[선택된 원문]\n${cleanSelected}`);
    }

    if (req.purpose === 'replace' && cleanSelected) {
      const charCount = cleanSelected.length;
      const minChars = Math.max(1, Math.round(charCount * 0.75));
      const maxChars = Math.max(charCount + 15, Math.round(charCount * 1.25));
      userPromptParts.push(
        [
          '[출력 형식 규칙 - 선택 영역 대체용 수정안]',
          `- 선택된 원문(약 ${charCount}자)을 그대로 대체할 수 있도록 원문과 유사한 길이(약 ${minChars}~${maxChars}자)의 단일 수정안만 출력하십시오.`,
          '- 원문의 문체, 단락/인라인 구조, 마크다운 표현 수준을 유지하십시오.',
          '- 인사말, 해설, 따옴표 감싸기, 여러 대안 나열을 포함하지 말고 원문 자리에 바로 넣을 문장만 반환하십시오.'
        ].join('\n')
      );
    } else if (req.purpose === 'annotate' && cleanSelected) {
      userPromptParts.push(
        [
          '[출력 형식 규칙 - 선택 문구 각주/부연 설명용]',
          '- 선택된 문구의 개념, 배경, 용어 의미 또는 실무상 주의사항을 독자가 이해하기 쉽게 부연 설명으로 작성하십시오.',
          '- 선택된 원문을 그대로 되풀이하지 말고, 문단 아래에 간결하게 붙일 수 있도록 큰 제목(#, ##)이나 인용 블록(>)으로 감싸지 말고 일반 문장과 불릿 위주로 작성하십시오.'
        ].join('\n')
      );
    }

    userPromptParts.push(`[요청]\n${req.prompt.trim()}`);

    try {
      const response = await client.models.generateContent({
        model,
        contents: userPromptParts.join('\n\n'),
        config: {
          systemInstruction: view.geminiSystemPrompt
        }
      });

      const directText = (response.text ?? '').trim();
      const fallbackText = (response.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? '')
        .join('')
        .trim();
      const text = directText || fallbackText;

      if (!text) {
        const reason = response.candidates?.[0]?.finishReason;
        throw new Error(
          reason
            ? `Gemini 응답이 비어 있습니다 (종료 사유: ${reason}).`
            : 'Gemini 응답에서 텍스트를 추출하지 못했습니다.'
        );
      }

      return { text, model };
    } catch (err) {
      throw formatGeminiError(err, model);
    }
  }

  async listAvailableModels(): Promise<GeminiModelOption[]> {
    const client = this.requireClient();
    try {
      const pager = await client.models.list({ config: { pageSize: 100 } });
      const results: GeminiModelOption[] = [];
      const seen = new Set<string>();

      for await (const item of pager) {
        if (results.length >= MAX_LISTED_MODELS) {
          break;
        }
        const rawName = item.name?.trim();
        if (!rawName) continue;
        const id = rawName.replace(/^(models\/)+/i, '');
        if (!id || seen.has(id)) continue;
        if (!isTextGenerationModel(item, id)) continue;

        seen.add(id);
        results.push({
          id,
          displayName: item.displayName?.trim() || id,
          description: item.description?.trim() || ''
        });
      }

      results.sort((a, b) => {
        const scoreDiff = scoreModelPriority(b.id) - scoreModelPriority(a.id);
        if (scoreDiff !== 0) return scoreDiff;
        return b.id.localeCompare(a.id);
      });

      return results;
    } catch (err) {
      throw formatGeminiError(err);
    }
  }

  async testConnection(): Promise<GeminiTestResult> {
    try {
      const result = await this.ask({
        selectedText: '',
        prompt: '연결 확인입니다. "OK"라고만 짧게 답하십시오.'
      });
      return {
        ok: true,
        message: `연결 성공 (${result.model}): ${result.text.slice(0, 80)}`
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : '연결 테스트 중 알 수 없는 오류가 발생했습니다.'
      };
    }
  }
}
