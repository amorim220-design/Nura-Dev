import {
  ArrowRight,
  FolderPlus,
  PauseOctagon,
  Play,
  Plus,
  RotateCcw,
} from 'lucide-react';
import type { NuraState, SystemStatusResponse } from '../types/nura';
import { computeProjectProgress } from '../lib/nuraCore';
import type { NavSection } from './Sidebar';

interface DashboardViewProps {
  state: NuraState;
  systemStatus: SystemStatusResponse | null;
  busyAction: string | null;
  testingBridge: boolean;
  onTestLocalBridge: () => Promise<unknown>;
  onNewProject: () => void;
  onNewMission: () => void;
  onContinueWhereLeftOff: () => void;
  onToggleGlobalPause: () => void;
  onSelectProjectAndNavigate: (projectId: string, section: NavSection) => void;
  onNavigate: (section: NavSection) => void;
}

const AGENT_STATUS_PT: Record<string, string> = {
  disponivel: 'Disponível',
  executando: 'Executando',
  pausado: 'Pausado',
  aguardando_aprovacao: 'Aguardando aprovação',
  erro: 'Erro',
  nao_conectado: 'Ponte local desconectada',
};

export function DashboardView({
  state,
  systemStatus,
  busyAction,
  testingBridge,
  onTestLocalBridge,
  onNewProject,
  onNewMission,
  onContinueWhereLeftOff,
  onToggleGlobalPause,
  onSelectProjectAndNavigate,
  onNavigate,
}: DashboardViewProps) {
  const activeProjects = state.projects.filter((p) => !p.archived);
  const ongoingMissions = state.missions.filter(
    (m) => m.status === 'em_andamento' || m.status === 'aguardando_aprovacao' || m.status === 'pausada'
  );
  const completedMissions = state.missions.filter((m) => m.status === 'concluida');
  const availableAgents = state.agents.filter((a) => a.status === 'disponivel');
  const resumableMission = state.missions.find(
    (m) => m.status === 'pausada' || m.status === 'aguardando_aprovacao' || m.status === 'erro'
  );

  const budgetPct = Math.min(
    100,
    Math.round((state.totalTokensUsed / Math.max(1, state.settings.tokenBudgetLimit)) * 100)
  );

  const coreV01Agents = state.agents.filter((a) => a.v01Priority === 'ativo');
  const bridgeStatusLabel = systemStatus?.localBridge?.statusLabel ?? 'Bridge desconectado';
  const bridgeConnected = systemStatus?.localBridge?.connected === true;

  return (
    <div className="mx-auto max-w-[1360px] space-y-6">
      {/* Command Header */}
      <section className="flex flex-col gap-4 pb-5 border-b border-[#1F2633]">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-100">
              Central de Comando
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-400">
              <span>Uma inteligência. Uma equipe. Infinitas possibilidades.</span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span>
                API Gemini:{' '}
                <strong className={systemStatus?.geminiConfigured ? 'text-emerald-400' : 'text-amber-400'}>
                  {systemStatus?.geminiConfigured ? 'Conectada' : 'Verificando'}
                </strong>
              </span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span>
                Modo: <strong className="text-sky-300 capitalize">{state.settings.operationMode}</strong>
              </span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span>
                NURA Local Bridge (opcional):{' '}
                <strong className={bridgeConnected ? 'text-emerald-400' : 'text-slate-300'}>
                  {bridgeStatusLabel}
                </strong>
              </span>
              <button
                type="button"
                disabled={testingBridge}
                onClick={onTestLocalBridge}
                className="text-xs font-medium text-sky-400 hover:text-sky-300 underline underline-offset-2 disabled:opacity-50 whitespace-nowrap"
              >
                {testingBridge ? 'Testando...' : 'Testar Conexão'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onNewProject}
              className="inline-flex items-center gap-2 rounded-lg border border-[#283244] bg-[#131823] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#1A2130] transition-colors whitespace-nowrap shrink-0"
            >
              <FolderPlus className="h-3.5 w-3.5 text-sky-400" />
              Novo Projeto
            </button>

            <button
              type="button"
              onClick={onNewMission}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Nova Missão
            </button>

            <button
              type="button"
              onClick={onContinueWhereLeftOff}
              disabled={busyAction === 'resume'}
              title={resumableMission ? `Retomar missão: ${resumableMission.title}` : 'Retomar contexto do projeto ativo'}
              className="inline-flex items-center gap-2 rounded-lg border border-sky-500/35 bg-sky-500/10 px-3.5 py-2 text-xs font-medium text-sky-300 hover:bg-sky-500/20 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Continuar de Onde Parou
            </button>

            <button
              type="button"
              onClick={onToggleGlobalPause}
              className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                state.globalPaused
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                  : 'border-amber-500/35 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
              }`}
            >
              {state.globalPaused ? (
                <>
                  <Play className="h-3.5 w-3.5" />
                  Retomar Operações
                </>
              ) : (
                <>
                  <PauseOctagon className="h-3.5 w-3.5" />
                  Pausar Todas as Operações
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {state.globalPaused && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200"
        >
          <span>Todas as operações dos agentes estão pausadas por segurança. Nenhuma chamada de IA será disparada até você retomar.</span>
          <button
            type="button"
            onClick={onToggleGlobalPause}
            className="font-semibold text-amber-300 underline hover:text-amber-100 whitespace-nowrap"
          >
            Retomar agora
          </button>
        </div>
      )}

      {/* 6 KPI Strip (Single Elevation, Tabular Numerals, Real Data Only) */}
      <section aria-label="Indicadores operacionais" className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <div className="rounded-xl border border-[#1F2633] bg-[#0F131A] p-4">
          <p className="text-xs text-slate-400">Projetos ativos</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-100">
            {activeProjects.length}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {state.projects.length - activeProjects.length} arquivado(s)
          </p>
        </div>

        <div className="rounded-xl border border-[#1F2633] bg-[#0F131A] p-4">
          <p className="text-xs text-slate-400">Missões em andamento</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-sky-400">
            {ongoingMissions.length}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {state.missions.filter((m) => m.status === 'aguardando_aprovacao').length} aguardando aprovação
          </p>
        </div>

        <div className="rounded-xl border border-[#1F2633] bg-[#0F131A] p-4">
          <p className="text-xs text-slate-400">Agentes disponíveis</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-emerald-400">
            {availableAgents.length}
            <span className="text-sm font-normal text-slate-500"> / {state.agents.length}</span>
          </p>
          <p className="mt-1 text-[11px] text-slate-500">3 núcleos V0.1 ativos</p>
        </div>

        <div className="rounded-xl border border-[#1F2633] bg-[#0F131A] p-4">
          <p className="text-xs text-slate-400">Missões concluídas</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-100">
            {completedMissions.length}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            Total registrado: {state.missions.length}
          </p>
        </div>

        <div className="rounded-xl border border-[#1F2633] bg-[#0F131A] p-4">
          <p className="text-xs text-slate-400">Erros encontrados</p>
          <p className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${state.totalErrors > 0 ? 'text-red-400' : 'text-slate-100'}`}>
            {state.totalErrors}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Logs reais auditados</p>
        </div>

        <div className="rounded-xl border border-[#1F2633] bg-[#0F131A] p-4">
          <p className="text-xs text-slate-400">Consumo de tokens</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-cyan-300">
            {state.totalTokensUsed.toLocaleString('pt-BR')}
          </p>
          <div className="mt-2 h-1.5 w-full rounded-full bg-[#1C2330] overflow-hidden">
            <div
              className="h-full bg-sky-400 transition-all"
              style={{ width: `${budgetPct}%` }}
            />
          </div>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {budgetPct}% de {state.settings.tokenBudgetLimit.toLocaleString('pt-BR')}
          </p>
        </div>
      </section>

      {/* Main 2-Column Balanced Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Left: Projects Progress + Core V0.1 Agents */}
        <div className="xl:col-span-7 flex flex-col gap-6">
          <section className="rounded-xl border border-[#1F2633] bg-[#0F131A] p-5">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-100">
                  Progresso Geral dos Projetos
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Progresso real calculado com base nas missões executadas em cada workspace.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('projetos')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-400 hover:text-sky-300 whitespace-nowrap"
              >
                Gerenciar projetos
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {activeProjects.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#273142] p-6 text-center">
                <p className="text-sm text-slate-400">Nenhum projeto ativo no momento.</p>
                <button
                  type="button"
                  onClick={onNewProject}
                  className="mt-3 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                >
                  Criar primeiro projeto
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#1D2431]">
                {activeProjects.map((project) => {
                  const pMissions = state.missions.filter((m) => m.projectId === project.id);
                  const pct = computeProjectProgress(pMissions);
                  const isCurrent = project.id === state.activeProjectId;

                  return (
                    <div key={project.id} className="py-3.5 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-sm font-medium text-slate-100">
                            <span className="truncate">{project.name}</span>
                            {isCurrent && (
                              <span className="text-xs font-normal text-sky-400">· Ativo</span>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span className="font-mono">v{project.version}</span>
                            <span aria-hidden="true">·</span>
                            <span>{project.languages.join(', ')}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{pMissions.length} missão(ões)</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {project.tokensUsed.toLocaleString('pt-BR')} tokens
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="font-mono text-xs tabular-nums text-slate-300">
                            {pct}%
                          </span>
                          <button
                            type="button"
                            onClick={() => onSelectProjectAndNavigate(project.id, 'ide')}
                            className="rounded-md border border-[#283244] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-[#171E2A] hover:text-slate-100 whitespace-nowrap"
                          >
                            Abrir IDE
                          </button>
                        </div>
                      </div>
                      <div className="mt-2.5 h-1.5 w-full rounded-full bg-[#1B222F] overflow-hidden">
                        <div
                          className="h-full bg-sky-400 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-[#1F2633] bg-[#0F131A] p-5 flex-1">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-100">
                  Núcleo Operacional V0.1
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Coordenador, Desenvolvedor e Auditor atuam em ciclo real via API Gemini.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('agentes')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-400 hover:text-sky-300 whitespace-nowrap"
              >
                Ver todos os 8 agentes
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {coreV01Agents.map((agent) => (
                <div
                  key={agent.id}
                  className="rounded-lg border border-[#222A38] bg-[#121720] p-3.5 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                      <span className="font-mono" style={{ color: agent.accentColor }}>
                        {agent.code}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {agent.tokensUsed.toLocaleString('pt-BR')} tok
                      </span>
                    </div>
                    <h3 className="mt-1.5 font-display text-sm font-semibold text-slate-100">
                      {agent.name}
                    </h3>
                    <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                      {agent.roleTitle}
                    </p>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-[#1E2532] flex items-center justify-between gap-2 text-[11px]">
                    <span
                      className={`shrink-0 ${
                        agent.status === 'disponivel'
                          ? 'text-emerald-400'
                          : agent.status === 'executando'
                            ? 'text-sky-400'
                            : agent.status === 'erro'
                              ? 'text-red-400'
                              : 'text-amber-400'
                      }`}
                    >
                      {AGENT_STATUS_PT[agent.status] ?? agent.status}
                    </span>
                    <span className="font-mono text-slate-500 truncate min-w-0">
                      {agent.modelId}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right: Real Activity History */}
        <section className="xl:col-span-5 rounded-xl border border-[#1F2633] bg-[#0F131A] p-5 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                Histórico de Atividades
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Registro autêntico de execuções, chats, edições e auditorias.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap shrink-0">
              {state.activities.length} evento(s)
            </span>
          </div>

          {state.activities.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center rounded-lg border border-dashed border-[#273142] p-8 text-center">
              <p className="text-sm font-medium text-slate-300">
                Nenhuma atividade executada ainda
              </p>
              <p className="mt-1.5 text-xs text-slate-500 max-w-xs leading-relaxed">
                O histórico exibe apenas operações reais. Inicie uma missão, converse com um agente ou edite um arquivo no Ambiente Dev para começar.
              </p>
              <button
                type="button"
                onClick={onNewMission}
                className="mt-4 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 text-xs font-medium text-sky-300 hover:bg-sky-500/20"
              >
                Iniciar primeira missão
              </button>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto max-h-[470px] divide-y divide-[#1D2431] pr-1">
              {state.activities.slice(0, 30).map((entry) => (
                <div key={entry.id} className="py-3 first:pt-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-xs font-medium text-slate-200">{entry.action}</p>
                    <time className="font-mono text-[11px] tabular-nums text-slate-500 shrink-0">
                      {new Date(entry.createdAt).toLocaleTimeString('pt-BR', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </time>
                  </div>
                  <p className="mt-1 text-xs text-slate-400 leading-relaxed">{entry.details}</p>
                  <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-500">
                    <span className="capitalize">{entry.agentId}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        entry.level === 'sucesso'
                          ? 'text-emerald-400'
                          : entry.level === 'erro'
                            ? 'text-red-400'
                            : entry.level === 'aviso'
                              ? 'text-amber-400'
                              : 'text-slate-400'
                      }
                    >
                      {entry.level}
                    </span>
                    {typeof entry.tokensUsed === 'number' && entry.tokensUsed > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-cyan-300">
                          {entry.tokensUsed.toLocaleString('pt-BR')} tok
                        </span>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
