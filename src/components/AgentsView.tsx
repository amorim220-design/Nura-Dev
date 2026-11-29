import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Pause,
  Play,
  Send,
  Square,
  Unplug,
} from 'lucide-react';
import type { AgentId, AIProviderId, NuraState, SystemStatusResponse } from '../types/nura';

interface AgentsViewProps {
  state: NuraState;
  systemStatus: SystemStatusResponse | null;
  onUpdateAgent: (
    agentId: AgentId,
    payload: { action?: 'iniciar' | 'pausar' | 'interromper'; modelId?: string; providerId?: AIProviderId }
  ) => Promise<void>;
  onSendChat: (agentId: AgentId, message: string) => Promise<void>;
}

const STATUS_META: Record<string, { label: string; colorClass: string }> = {
  disponivel: { label: 'Disponível', colorClass: 'text-emerald-400' },
  executando: { label: 'Executando', colorClass: 'text-sky-400' },
  pausado: { label: 'Pausado', colorClass: 'text-amber-400' },
  aguardando_aprovacao: { label: 'Aguardando aprovação', colorClass: 'text-amber-300' },
  erro: { label: 'Erro', colorClass: 'text-red-400' },
  nao_conectado: { label: 'Ponte local desconectada', colorClass: 'text-slate-400' },
};

export function AgentsView({
  state,
  systemStatus,
  onUpdateAgent,
  onSendChat,
}: AgentsViewProps) {
  const [selectedAgentId, setSelectedAgentId] = useState<AgentId>('coordenador');
  const [activeTab, setActiveTab] = useState<'chat' | 'historico'>('chat');
  const [messageInput, setMessageInput] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const selectedAgent =
    state.agents.find((a) => a.id === selectedAgentId) ?? state.agents[0];
  const activeProject = state.projects.find((p) => p.id === state.activeProjectId);

  const agentMessages = state.chats.filter(
    (c) => c.projectId === state.activeProjectId && c.agentId === selectedAgent.id
  );
  const agentActivities = state.activities.filter((a) => a.agentId === selectedAgent.id);

  const providers = systemStatus?.providers ?? [];

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!messageInput.trim() || sending) return;
    setChatError(null);
    setSending(true);
    try {
      await onSendChat(selectedAgent.id, messageInput.trim());
      setMessageInput('');
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Erro ao conversar com o agente.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1360px] space-y-6">
      <div className="pb-5 border-b border-[#1F2633]">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-100">
          Equipe de Agentes Inteligentes
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          8 agentes especializados com identidade, status em tempo real, modelo individual e chat conectado à memória isolada do projeto{' '}
          <strong className="text-slate-200">{activeProject?.name}</strong>.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: All 8 Agents Roster */}
        <section aria-label="Lista de agentes" className="xl:col-span-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2.5">
          {state.agents.map((agent) => {
            const isSelected = agent.id === selectedAgent.id;
            const meta = STATUS_META[agent.status] ?? { label: agent.status, colorClass: 'text-slate-400' };

            return (
              <button
                key={agent.id}
                type="button"
                onClick={() => {
                  setSelectedAgentId(agent.id);
                  setChatError(null);
                }}
                className={`w-full text-left rounded-xl border p-3.5 transition-colors ${
                  isSelected
                    ? 'border-sky-500/50 bg-[#131A26]'
                    : 'border-[#1F2633] bg-[#0F131A] hover:border-[#2C3648]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="font-mono text-xs font-semibold shrink-0"
                      style={{ color: agent.accentColor }}
                    >
                      {agent.code}
                    </span>
                    <span className="font-display text-sm font-semibold text-slate-100 truncate">
                      {agent.name}
                    </span>
                  </div>
                  <span className={`inline-flex items-center gap-1 text-[11px] font-medium shrink-0 ${meta.colorClass}`}>
                    {agent.status === 'disponivel' && <CheckCircle2 className="h-3 w-3" />}
                    {agent.status === 'erro' && <AlertCircle className="h-3 w-3" />}
                    {agent.status === 'nao_conectado' && <Unplug className="h-3 w-3" />}
                    {meta.label}
                  </span>
                </div>

                <p className="mt-1 text-xs text-slate-400 truncate">{agent.roleTitle}</p>

                <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span className="font-mono truncate">{agent.modelId}</span>
                  <span className="font-mono tabular-nums shrink-0">
                    {agent.tokensUsed.toLocaleString('pt-BR')} tokens
                  </span>
                </div>
              </button>
            );
          })}
        </section>

        {/* Right: Selected Agent Control & Real Gemini Chat */}
        <section className="xl:col-span-7 rounded-xl border border-[#1F2633] bg-[#0F131A] flex flex-col min-h-[620px]">
          {/* Agent Header + Controls */}
          <div className="p-5 border-b border-[#1F2633] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono font-semibold" style={{ color: selectedAgent.accentColor }}>
                    {selectedAgent.code}
                  </span>
                  <span className="text-slate-600" aria-hidden="true">·</span>
                  <span className="text-slate-400">
                    {selectedAgent.v01Priority === 'ativo'
                      ? 'Prioridade V0.1 (Fluxo Orquestrado)'
                      : selectedAgent.v01Priority === 'suporte_chat'
                        ? 'Especialista V0.1 (Chat Real Gemini)'
                        : 'Requer Ponte Local (V0.2)'}
                  </span>
                </div>
                <h2 className="mt-1 font-display text-lg font-bold text-slate-100">
                  {selectedAgent.name} — {selectedAgent.roleTitle}
                </h2>
                <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                  {selectedAgent.description}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onUpdateAgent(selectedAgent.id, { action: 'iniciar' })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20 whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5" />
                  Iniciar
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateAgent(selectedAgent.id, { action: 'pausar' })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/20 whitespace-nowrap"
                >
                  <Pause className="h-3.5 w-3.5" />
                  Pausar
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateAgent(selectedAgent.id, { action: 'interromper' })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/20 whitespace-nowrap"
                >
                  <Square className="h-3 w-3" />
                  Interromper
                </button>
              </div>
            </div>

            {/* Model Selection + Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#1D2431]">
              <div>
                <label htmlFor="agent-provider-select" className="block text-[11px] text-slate-400 mb-1">
                  Provedor de IA
                </label>
                <select
                  id="agent-provider-select"
                  value={selectedAgent.providerId}
                  onChange={(e) => {
                    const nextProv = e.target.value as AIProviderId;
                    const found = providers.find((p) => p.id === nextProv);
                    const firstModel = found?.models[0]?.id ?? 'gemini-4-hydrogen';
                    onUpdateAgent(selectedAgent.id, { providerId: nextProv, modelId: firstModel });
                  }}
                  className="w-full rounded-lg border border-[#252E3D] bg-[#090B10] px-2.5 py-1.5 text-xs text-slate-100"
                >
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} {p.status === 'conectado' ? '' : '(Não conectado)'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="agent-model-select" className="block text-[11px] text-slate-400 mb-1">
                  Modelo Selecionado
                </label>
                <select
                  id="agent-model-select"
                  value={selectedAgent.modelId}
                  onChange={(e) => onUpdateAgent(selectedAgent.id, { modelId: e.target.value })}
                  className="w-full rounded-lg border border-[#252E3D] bg-[#090B10] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                >
                  {(providers.find((p) => p.id === selectedAgent.providerId)?.models ?? []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col justify-center">
                <span className="text-[11px] text-slate-400">Consumo & Chamadas Reais</span>
                <span className="mt-1 font-mono text-xs tabular-nums text-cyan-300">
                  {selectedAgent.tokensUsed.toLocaleString('pt-BR')} tokens · {selectedAgent.callsCount} chamada(s)
                </span>
              </div>
            </div>

            {selectedAgent.currentTaskSummary && (
              <p className="text-xs text-sky-300">
                Tarefa atual: {selectedAgent.currentTaskSummary}
              </p>
            )}

            {/* Sub-tabs: Chat vs Activity History */}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setActiveTab('chat')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'chat'
                    ? 'bg-sky-500/15 text-sky-300'
                    : 'text-slate-400 hover:bg-[#171E2A] hover:text-slate-200'
                }`}
              >
                Chat Individual ({agentMessages.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('historico')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'historico'
                    ? 'bg-sky-500/15 text-sky-300'
                    : 'text-slate-400 hover:bg-[#171E2A] hover:text-slate-200'
                }`}
              >
                Histórico de Atividades ({agentActivities.length})
              </button>
            </div>
          </div>

          {activeTab === 'chat' ? (
            <>
              <div className="flex-1 overflow-y-auto p-5 space-y-4 max-h-[380px]">
                {selectedAgent.providerId !== 'gemini' && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200 leading-relaxed">
                    O provedor <strong>{selectedAgent.providerId}</strong> não está conectado nesta instância. Para conversar com este agente agora usando a API real, selecione <strong>Google Gemini</strong> no seletor acima.
                  </div>
                )}

                {agentMessages.length === 0 ? (
                  <div className="py-12 text-center space-y-2">
                    <p className="text-sm font-medium text-slate-300">
                      Nenhuma conversa iniciada com {selectedAgent.name} neste projeto
                    </p>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      Envie uma instrução técnica ou pergunta arquitetural. A resposta é processada em tempo real no servidor via API Gemini usando a memória isolada deste projeto.
                    </p>
                  </div>
                ) : (
                  agentMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                          msg.role === 'user'
                            ? 'bg-sky-500/15 border border-sky-500/30 text-slate-100'
                            : msg.error
                              ? 'bg-red-500/10 border border-red-500/30 text-red-200'
                              : 'bg-[#141A24] border border-[#232C3C] text-slate-200'
                        }`}
                      >
                        {msg.content}
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-500 font-mono">
                        <span>{msg.role === 'user' ? 'Você' : selectedAgent.name}</span>
                        {msg.modelUsed && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{msg.modelUsed}</span>
                          </>
                        )}
                        {typeof msg.tokensUsed === 'number' && msg.tokensUsed > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{msg.tokensUsed} tok</span>
                          </>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleSend} className="p-4 border-t border-[#1F2633] space-y-2">
                {chatError && (
                  <p role="alert" className="text-xs text-red-400">
                    {chatError}
                  </p>
                )}
                <div className="flex gap-2">
                  <label htmlFor="agent-chat-input" className="sr-only">
                    Mensagem para {selectedAgent.name}
                  </label>
                  <input
                    id="agent-chat-input"
                    type="text"
                    value={messageInput}
                    onChange={(e) => setMessageInput(e.target.value)}
                    disabled={sending}
                    placeholder={`Enviar comando ou pergunta para ${selectedAgent.name}...`}
                    className="flex-1 rounded-lg border border-[#252E3D] bg-[#090B10] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sending || !messageInput.trim()}
                    className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {sending ? 'Consultando...' : 'Enviar'}
                  </button>
                </div>
              </form>
            </>
          ) : (
            <div className="flex-1 overflow-y-auto p-5 max-h-[450px] divide-y divide-[#1D2431]">
              {agentActivities.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500">
                  Nenhuma atividade real registrada para {selectedAgent.name} até o momento.
                </p>
              ) : (
                agentActivities.map((act) => (
                  <div key={act.id} className="py-3 first:pt-0">
                    <div className="flex justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-200">{act.action}</span>
                      <time className="font-mono text-[11px] text-slate-500">
                        {new Date(act.createdAt).toLocaleString('pt-BR')}
                      </time>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">{act.details}</p>
                  </div>
                ))
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
