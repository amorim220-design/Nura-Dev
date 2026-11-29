import type { AIProviderId, AIProviderInfo, LocalBridgeStatus } from '../../src/types/nura';
import { parseLocalBridgeHandshake, validateLocalBridgeUrl } from '../../src/lib/nuraCore';
import { geminiProvider } from './geminiProvider';
import type { AIProviderAdapter } from './types';

const DISCONNECTED_CAPABILITIES = {
  filesystem: false,
  git: false,
  codexCli: false,
  compilers: false,
  terminalShell: false,
};

let cachedBridgeStatus: LocalBridgeStatus | null = null;

function buildDefaultBridgeStatus(): LocalBridgeStatus {
  const urlCheck = validateLocalBridgeUrl(process.env.NURA_LOCAL_BRIDGE_URL);
  return {
    optional: true,
    connected: false,
    statusLabel: 'Bridge desconectado',
    endpointConfigured: urlCheck.configured,
    os: null,
    lastCheckedAt: null,
    latencyMs: null,
    capabilities: { ...DISCONNECTED_CAPABILITIES },
    message: urlCheck.configured
      ? 'NURA Local Bridge ainda não foi verificado nesta sessão. Clique em "Testar Conexão" para verificar disponibilidade. Todas as funções independentes com Gemini continuam ativas.'
      : 'Serviço local opcional não instalado ou não configurado. Todas as funcionalidades independentes da NURA DEV continuam operando normalmente utilizando Gemini.',
  };
}

export function getProviderAdapter(providerId: AIProviderId): AIProviderAdapter | null {
  if (providerId === 'gemini') {
    return geminiProvider;
  }
  return null;
}

export function getProvidersCatalog(): AIProviderInfo[] {
  const geminiReady = geminiProvider.isConfigured();

  return [
    {
      id: 'gemini',
      name: 'Google Gemini',
      status: geminiReady ? 'conectado' : 'chave_ausente',
      statusLabel: geminiReady ? 'Conectado (Backend)' : 'Chave ausente no servidor',
      description: 'Integração oficial ativa via SDK @google/genai no servidor Node.js.',
      models: [
        {
          id: 'gemini-4-hydrogen',
          label: 'Gemini 4 Hydrogen (Equilibrado / Avançado)',
          tier: 'equilibrado',
          available: geminiReady,
        },
        {
          id: 'gemini-3.1-flash-lite',
          label: 'Gemini 3.1 Flash Lite (Econômico / Rápido)',
          tier: 'economico',
          available: geminiReady,
        },
      ],
    },
    {
      id: 'openai',
      name: 'OpenAI',
      status: 'nao_conectado',
      statusLabel: 'Não conectado (Arquitetura modular pronta)',
      description: 'Adaptador reservado para modelos GPT/o-series em versão futura com configuração no servidor.',
      models: [
        { id: 'gpt-4.1', label: 'GPT-4.1 (Não conectado)', tier: 'avancado', available: false },
        { id: 'gpt-4.1-mini', label: 'GPT-4.1 Mini (Não conectado)', tier: 'economico', available: false },
      ],
    },
    {
      id: 'codex_cli',
      name: 'Codex CLI',
      status: 'nao_conectado',
      statusLabel: 'Bridge desconectado (Integração opcional)',
      description: 'Requer NURA Local Bridge instalado e conectado. Não há simulação de execução local.',
      models: [
        { id: 'codex-cli-local', label: 'Codex CLI Local (Bridge desconectado)', tier: 'avancado', available: false },
      ],
    },
    {
      id: 'claude',
      name: 'Anthropic Claude',
      status: 'nao_conectado',
      statusLabel: 'Não conectado (Arquitetura modular pronta)',
      description: 'Adaptador modular preparado para integração futura via servidor seguro.',
      models: [
        { id: 'claude-sonnet', label: 'Claude Sonnet (Não conectado)', tier: 'avancado', available: false },
      ],
    },
    {
      id: 'deepseek',
      name: 'DeepSeek',
      status: 'nao_conectado',
      statusLabel: 'Não conectado (Arquitetura modular pronta)',
      description: 'Adaptador modular preparado para modelos DeepSeek Coder/Reasoner.',
      models: [
        { id: 'deepseek-coder', label: 'DeepSeek Coder (Não conectado)', tier: 'equilibrado', available: false },
      ],
    },
    {
      id: 'ollama',
      name: 'Ollama',
      status: 'nao_conectado',
      statusLabel: 'Bridge desconectado (Integração opcional)',
      description: 'Inferência local via Ollama requer o NURA Local Bridge conectado.',
      models: [
        { id: 'ollama-qwen-coder', label: 'Ollama Local (Bridge desconectado)', tier: 'economico', available: false },
      ],
    },
    {
      id: 'local',
      name: 'NURA Local Bridge / Compilação',
      status: 'nao_conectado',
      statusLabel: 'Bridge desconectado (Integração opcional)',
      description: 'Serviço local opcional (Windows/Linux) para compiladores, Git, shell real e Codex CLI.',
      models: [
        { id: 'local-bridge-required', label: 'NURA Local Bridge (Desconectado)', tier: 'economico', available: false },
      ],
    },
  ];
}

export function getLocalBridgeStatus(): LocalBridgeStatus {
  if (!cachedBridgeStatus) {
    cachedBridgeStatus = buildDefaultBridgeStatus();
  }
  return cachedBridgeStatus;
}

export async function testLocalBridgeConnection(): Promise<LocalBridgeStatus> {
  const checkedAt = new Date().toISOString();
  const urlCheck = validateLocalBridgeUrl(process.env.NURA_LOCAL_BRIDGE_URL);

  if (!urlCheck.configured || !urlCheck.valid || !urlCheck.healthUrl) {
    cachedBridgeStatus = {
      optional: true,
      connected: false,
      statusLabel: 'Bridge desconectado',
      endpointConfigured: urlCheck.configured,
      os: null,
      lastCheckedAt: checkedAt,
      latencyMs: null,
      capabilities: { ...DISCONNECTED_CAPABILITIES },
      message: urlCheck.configured
        ? `${urlCheck.error} O NURA DEV continua operando normalmente com Gemini.`
        : 'Nenhum serviço NURA Local Bridge configurado ou detectado. O acesso local, terminal real e Codex CLI permanecem desabilitados; todas as funções independentes com Gemini continuam funcionando normalmente.',
    };
    return cachedBridgeStatus;
  }

  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);

  try {
    const response = await fetch(urlCheck.healthUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    const latencyMs = Date.now() - startedAt;

    if (!response.ok) {
      cachedBridgeStatus = {
        optional: true,
        connected: false,
        statusLabel: 'Bridge desconectado',
        endpointConfigured: true,
        os: null,
        lastCheckedAt: checkedAt,
        latencyMs,
        capabilities: { ...DISCONNECTED_CAPABILITIES },
        message: `Serviço local respondeu com HTTP ${response.status}. A conexão não foi estabelecida; todas as funções independentes com Gemini permanecem operacionais.`,
      };
      return cachedBridgeStatus;
    }

    const body = await response.json().catch(() => null);
    const parsed = parseLocalBridgeHandshake(body);

    if (!parsed.valid) {
      cachedBridgeStatus = {
        optional: true,
        connected: false,
        statusLabel: 'Bridge desconectado',
        endpointConfigured: true,
        os: null,
        lastCheckedAt: checkedAt,
        latencyMs,
        capabilities: { ...DISCONNECTED_CAPABILITIES },
        message:
          'O endpoint configurado não retornou um handshake válido do NURA Local Bridge. Conexão recusada por segurança.',
      };
      return cachedBridgeStatus;
    }

    cachedBridgeStatus = {
      optional: true,
      connected: true,
      statusLabel: 'Bridge conectado',
      endpointConfigured: true,
      os: parsed.os,
      lastCheckedAt: checkedAt,
      latencyMs,
      capabilities: parsed.capabilities,
      message: `NURA Local Bridge conectado${parsed.os ? ` (${parsed.os})` : ''} em ${latencyMs}ms.`,
    };
    return cachedBridgeStatus;
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    cachedBridgeStatus = {
      optional: true,
      connected: false,
      statusLabel: 'Bridge desconectado',
      endpointConfigured: true,
      os: null,
      lastCheckedAt: checkedAt,
      latencyMs: Date.now() - startedAt,
      capabilities: { ...DISCONNECTED_CAPABILITIES },
      message: isTimeout
        ? 'Tempo limite excedido (3s) ao tentar conectar ao NURA Local Bridge. O serviço local não está ativo; o NURA DEV segue operando normalmente com Gemini.'
        : 'Não foi possível alcançar o NURA Local Bridge. Verifique se o serviço local está instalado e em execução. Todas as funções independentes com Gemini continuam disponíveis.',
    };
    return cachedBridgeStatus;
  } finally {
    clearTimeout(timeout);
  }
}
