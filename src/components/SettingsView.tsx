import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, RefreshCw, ShieldCheck, Unplug } from 'lucide-react';
import type { LocalBridgeStatus, NuraState, OperationMode, SafetySettings, SystemStatusResponse } from '../types/nura';

interface SettingsViewProps {
  state: NuraState;
  systemStatus: SystemStatusResponse | null;
  testingBridge: boolean;
  onTestLocalBridge: () => Promise<LocalBridgeStatus | null>;
  onUpdateSettings: (settings: Partial<SafetySettings>) => Promise<void>;
}

const MODES: Array<{
  id: OperationMode;
  title: string;
  summary: string;
}> = [
  {
    id: 'economico',
    title: 'Econômico',
    summary: 'Prioriza Gemini 3.1 Flash Lite, reduz ciclos de revisão e minimiza consumo de tokens.',
  },
  {
    id: 'equilibrado',
    title: 'Equilibrado',
    summary: 'Usa modelos leves para planejamento/documentação e Gemini 4 Hydrogen para código e auditoria.',
  },
  {
    id: 'avancado',
    title: 'Avançado',
    summary: 'Direciona raciocínio aprofundado (Thinking HIGH) com Gemini 4 Hydrogen para missões complexas.',
  },
  {
    id: 'autonomo',
    title: 'Autônomo',
    summary: 'Executa o ciclo completo dentro dos limites de orçamento e proteções sem pausas intermediárias.',
  },
  {
    id: 'manual',
    title: 'Manual',
    summary: 'Solicita aprovação explícita com visualização das mudanças antes de gravar qualquer arquivo.',
  },
];

export function SettingsView({
  state,
  systemStatus,
  testingBridge,
  onTestLocalBridge,
  onUpdateSettings,
}: SettingsViewProps) {
  const [form, setForm] = useState<SafetySettings>(state.settings);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setForm(state.settings);
  }, [state.settings]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    try {
      await onUpdateSettings(form);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  const providers = systemStatus?.providers ?? [];
  const bridge = systemStatus?.localBridge;

  return (
    <div className="mx-auto max-w-[1200px] space-y-6">
      <div className="pb-5 border-b border-[#1F2633]">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-100">
          Configurações, Segurança e Provedores
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Configure modos de operação, orçamento de tokens, travas anti-loop e acompanhe a arquitetura de provedores e ponte local.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* 5 Operation Modes */}
        <section className="rounded-xl border border-[#1F2633] bg-[#0F131A] p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Modos de Operação
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Define como os agentes escolhem modelos, profundidade de raciocínio e exigência de aprovação humana.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
            {MODES.map((m) => {
              const selected = form.operationMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, operationMode: m.id }))}
                  aria-pressed={selected}
                  className={`text-left rounded-xl border p-3.5 transition-colors ${
                    selected
                      ? 'border-sky-400 bg-sky-500/10'
                      : 'border-[#222A38] bg-[#0B0E14] hover:border-[#313D52]'
                  }`}
                >
                  <div className="font-display text-sm font-semibold text-slate-100">{m.title}</div>
                  <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">{m.summary}</p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Budget, Loop Prevention & Safety Rules */}
        <section className="rounded-xl border border-[#1F2633] bg-[#0F131A] p-6 space-y-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-sky-400" />
            <h2 className="font-display text-base font-semibold text-slate-100">
              Orçamento, Limites e Proteções Operacionais
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="cfg-budget" className="block text-xs font-medium text-slate-300 mb-1.5">
                Limite de Orçamento (tokens)
              </label>
              <input
                id="cfg-budget"
                type="number"
                min={1000}
                step={1000}
                value={form.tokenBudgetLimit}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, tokenBudgetLimit: Number(e.target.value) || 10000 }))
                }
                className="w-full rounded-lg border border-[#252E3D] bg-[#090B10] px-3 py-2 font-mono text-sm tabular-nums text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="cfg-max-calls" className="block text-xs font-medium text-slate-300 mb-1.5">
                Máximo de Chamadas por Missão
              </label>
              <input
                id="cfg-max-calls"
                type="number"
                min={2}
                max={40}
                value={form.maxCallsPerMission}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, maxCallsPerMission: Number(e.target.value) || 8 }))
                }
                className="w-full rounded-lg border border-[#252E3D] bg-[#090B10] px-3 py-2 font-mono text-sm tabular-nums text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="cfg-max-reviews" className="block text-xs font-medium text-slate-300 mb-1.5">
                Máx. Ciclos Auditor ↔ Desenvolvedor
              </label>
              <input
                id="cfg-max-reviews"
                type="number"
                min={0}
                max={5}
                value={form.maxReviewCycles}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, maxReviewCycles: Number(e.target.value) }))
                }
                className="w-full rounded-lg border border-[#252E3D] bg-[#090B10] px-3 py-2 font-mono text-sm tabular-nums text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#1D2431]">
            <label className="flex items-start gap-3 rounded-lg border border-[#1E2634] bg-[#0B0E14] p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.autoSnapshotBeforeWrite}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, autoSnapshotBeforeWrite: e.target.checked }))
                }
                className="mt-0.5 accent-sky-500"
              />
              <div>
                <span className="block text-xs font-medium text-slate-200">
                  Criar snapshot automático antes de alterações
                </span>
                <span className="text-[11px] text-slate-400">
                  Permite reversão imediata no Ambiente Dev antes de qualquer escrita de agente ou usuário.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-3 rounded-lg border border-[#1E2634] bg-[#0B0E14] p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.requireApprovalBeforeFileWrite}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, requireApprovalBeforeFileWrite: e.target.checked }))
                }
                className="mt-0.5 accent-sky-500"
              />
              <div>
                <span className="block text-xs font-medium text-slate-200">
                  Exigir aprovação humana antes de gravar código
                </span>
                <span className="text-[11px] text-slate-400">
                  Pausa a missão para revisão antes de gravar arquivos (sempre ativo no modo Manual).
                </span>
              </div>
            </label>

            <label className="flex items-start gap-3 rounded-lg border border-[#1E2634] bg-[#0B0E14] p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.allowParallelExecution}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, allowParallelExecution: e.target.checked }))
                }
                className="mt-0.5 accent-sky-500"
              />
              <div>
                <span className="block text-xs font-medium text-slate-200">
                  Execução paralela de subtarefas independentes
                </span>
                <span className="text-[11px] text-slate-400">
                  Com verificação automática de conflito de caminhos de arquivo antes da execução simultânea.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-3 rounded-lg border border-[#1E2634] bg-[#0B0E14] p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.requireApprovalBeforeDelete}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, requireApprovalBeforeDelete: e.target.checked }))
                }
                className="mt-0.5 accent-sky-500"
              />
              <div>
                <span className="block text-xs font-medium text-slate-200">
                  Bloquear exclusões acidentais e comandos destrutivos
                </span>
                <span className="text-[11px] text-slate-400">
                  Exige confirmação explícita e impede acesso a caminhos fora do projeto.
                </span>
              </div>
            </label>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-emerald-400">
              {savedNotice ? 'Configurações persistidas no servidor.' : ''}
            </span>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-sky-500 px-5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              {saving ? 'Salvando...' : 'Salvar Configurações'}
            </button>
          </div>
        </section>
      </form>

      {/* Modular AI Providers Matrix */}
      <section className="rounded-xl border border-[#1F2633] bg-[#0F131A] p-6 space-y-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-100">
            Arquitetura Modular de Provedores de IA
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Chaves e credenciais são gerenciadas exclusivamente no backend. Provedores ainda não integrados nunca são simulados.
          </p>
        </div>

        <div className="divide-y divide-[#1D2431]">
          {providers.map((prov) => (
            <div key={prov.id} className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="text-sm font-medium text-slate-100">{prov.name}</h3>
                <p className="text-xs text-slate-400 mt-0.5">{prov.description}</p>
              </div>
              <div
                className={`inline-flex items-center gap-1.5 text-xs font-medium shrink-0 ${
                  prov.status === 'conectado'
                    ? 'text-emerald-400'
                    : prov.status === 'chave_ausente'
                      ? 'text-amber-400'
                      : 'text-slate-400'
                }`}
              >
                {prov.status === 'conectado' ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <Unplug className="h-3.5 w-3.5" />
                )}
                {prov.statusLabel}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Optional NURA Local Bridge Service (Windows / Linux) */}
      <section className="rounded-xl border border-[#1F2633] bg-[#0F131A] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              NURA Local Bridge (Integração Opcional)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              A ausência do serviço local não impede o uso da NURA DEV — todas as funções independentes continuam ativas com Gemini.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                bridge?.connected ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {bridge?.connected ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <Unplug className="h-3.5 w-3.5" />
              )}
              {bridge?.statusLabel ?? 'Bridge desconectado'}
            </span>
            <button
              type="button"
              disabled={testingBridge}
              onClick={onTestLocalBridge}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 text-xs font-medium text-sky-300 hover:bg-sky-500/20 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${testingBridge ? 'animate-spin' : ''}`} />
              {testingBridge ? 'Testando conexão...' : 'Testar Conexão'}
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-[#1E2634] bg-[#0B0E14] p-3.5 space-y-1.5 text-xs">
          <p className="text-slate-300 leading-relaxed">
            {bridge?.message ??
              'Serviço local opcional não instalado ou não conectado. Todas as funcionalidades independentes da NURA DEV continuam operando normalmente utilizando Gemini.'}
          </p>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 font-mono">
            <span>Variável no servidor: NURA_LOCAL_BRIDGE_URL ({bridge?.endpointConfigured ? 'definida' : 'não definida'})</span>
            {bridge?.lastCheckedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Último teste: {new Date(bridge.lastCheckedAt).toLocaleTimeString('pt-BR')}
                  {typeof bridge.latencyMs === 'number' ? ` (${bridge.latencyMs}ms)` : ''}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-1 text-xs">
          {[
            ['Sistema de Arquivos', bridge?.capabilities.filesystem],
            ['Git Local', bridge?.capabilities.git],
            ['Codex CLI', bridge?.capabilities.codexCli],
            ['Compiladores', bridge?.capabilities.compilers],
            ['Shell Real', bridge?.capabilities.terminalShell],
          ].map(([label, enabled]) => (
            <div key={String(label)} className="rounded-lg border border-[#1E2634] bg-[#0B0E14] p-2.5">
              <div className="text-slate-300 font-medium">{String(label)}</div>
              <div className={`mt-1 text-[11px] ${enabled ? 'text-emerald-400' : 'text-slate-500'}`}>
                {enabled ? 'Conectado' : 'Bridge desconectado'}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
