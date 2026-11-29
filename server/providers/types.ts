import type { AIProviderId } from '../../src/types/nura';

export interface ProviderGenerateRequest {
  modelId: string;
  systemInstruction: string;
  prompt: string;
  thinkingLevel?: 'LOW' | 'MEDIUM' | 'HIGH';
  responseSchema?: Record<string, unknown>;
  history?: Array<{ role: 'user' | 'model'; text: string }>;
  signal?: AbortSignal;
}

export interface ProviderGenerateResponse {
  text: string;
  modelUsed: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface AIProviderAdapter {
  id: AIProviderId;
  name: string;
  isConfigured(): boolean;
  generate(req: ProviderGenerateRequest): Promise<ProviderGenerateResponse>;
}
