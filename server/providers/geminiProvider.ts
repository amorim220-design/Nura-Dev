import { GoogleGenAI, ThinkingLevel, type GenerateContentResponse } from '@google/genai';
import type {
  AIProviderAdapter,
  ProviderGenerateRequest,
  ProviderGenerateResponse,
} from './types';

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY não está configurada no ambiente do servidor. Configure a chave no painel Settings > Secrets do AI Studio.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function mapThinkingLevel(level: 'LOW' | 'MEDIUM' | 'HIGH' | undefined, modelId: string): ThinkingLevel | undefined {
  if (!level) return undefined;
  if (modelId === 'gemini-3.1-flash-lite') {
    return level === 'HIGH' ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW;
  }
  if (level === 'LOW') return ThinkingLevel.LOW;
  if (level === 'HIGH') return ThinkingLevel.HIGH;
  return ThinkingLevel.MEDIUM;
}

function normalizeGeminiError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    return new Error(
      'Chave da API Gemini inválida ou sem permissão. Verifique a configuração no painel Settings > Secrets.'
    );
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    return new Error(
      'Cota da API Gemini temporariamente esgotada (429). Aguarde alguns segundos ou altere para o modo Econômico.'
    );
  }
  if (msg.includes('404') || msg.includes('NOT_FOUND')) {
    return new Error(
      'Modelo Gemini solicitado não encontrado ou indisponível nesta chave. Selecione gemini-4-hydrogen ou gemini-3.1-flash-lite.'
    );
  }
  return new Error(`Falha na comunicação com a API Gemini: ${msg}`);
}

export class GeminiProviderAdapter implements AIProviderAdapter {
  id = 'gemini' as const;
  name = 'Google Gemini';

  isConfigured(): boolean {
    const key = process.env.GEMINI_API_KEY;
    return Boolean(key && key.trim().length > 0 && key !== 'MY_GEMINI_API_KEY');
  }

  async generate(req: ProviderGenerateRequest): Promise<ProviderGenerateResponse> {
    if (req.signal?.aborted) {
      throw new Error('Operação interrompida pelo usuário.');
    }

    const ai = createGeminiClient();
    const modelId =
      req.modelId === 'gemini-3.1-flash-lite' || req.modelId === 'gemini-4-hydrogen'
        ? req.modelId
        : 'gemini-4-hydrogen';

    const thinkingLevel = mapThinkingLevel(req.thinkingLevel, modelId);

    const contents =
      req.history && req.history.length > 0
        ? [
            ...req.history.map((turn) => ({
              role: turn.role,
              parts: [{ text: turn.text }],
            })),
            { role: 'user', parts: [{ text: req.prompt }] },
          ]
        : req.prompt;

    const config: Record<string, unknown> = {
      systemInstruction: req.systemInstruction,
    };

    if (thinkingLevel) {
      config.thinkingConfig = { thinkingLevel };
    }

    if (req.responseSchema) {
      config.responseMimeType = 'application/json';
      config.responseSchema = req.responseSchema;
    }

    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (req.signal?.aborted) {
        throw new Error('Operação interrompida pelo usuário.');
      }
      try {
        const response: GenerateContentResponse = await ai.models.generateContent({
          model: modelId,
          contents,
          config,
        });

        const text = (response.text ?? '').trim();
        const usage = response.usageMetadata;
        const promptTokens = usage?.promptTokenCount ?? 0;
        const completionTokens = usage?.candidatesTokenCount ?? 0;
        const totalTokens = usage?.totalTokenCount ?? promptTokens + completionTokens;

        return {
          text,
          modelUsed: modelId,
          promptTokens,
          completionTokens,
          totalTokens,
        };
      } catch (error) {
        lastError = error;
        const message = error instanceof Error ? error.message : String(error);
        const isTransient = message.includes('503') || message.includes('500') || message.includes('fetch failed');
        if (!isTransient || attempt === 1) {
          throw normalizeGeminiError(error);
        }
        await new Promise((resolve) => setTimeout(resolve, 900 * (attempt + 1)));
      }
    }

    throw normalizeGeminiError(lastError);
  }
}

export const geminiProvider = new GeminiProviderAdapter();
