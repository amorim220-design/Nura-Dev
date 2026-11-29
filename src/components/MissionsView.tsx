import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Play,
  RotateCcw,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { Mission, MissionStage, NuraState } from '../types/nura';

interface MissionsViewProps {
  state: NuraState;
  busyAction: string | null;
  onStartMission: (payload: { title: string; objective: string }) => Promise<void>;
  onResumeMission: (missionId: string) => Promise<void>;
  onApproveMission: (missionId: string) => Promise<void>;
  onRejectMission: (missionId: string) => Promise<void>;
  onOpenIde: () => void;
}

const PIPELINE_STAGES: Array<{ id: MissionStage; label: string }> = [
  { id: 'solicitacao', label: '1. Solicitação' },
  { id: 'planejamento', label: '2. Planejamento' },
  { id: 'distribuicao', label: '3. Distribuição' },
  { id: 'implementacao', label: '4. Implementação' },
  { id: 'auditoria', label: '5. Auditoria' },
  { id: 'revisao', label: '6. Revisão' },
  { id: 'testes', label: '7. Testes' },
  { id: 'documentacao', label: '8. Documentação' },
  { id: 'entrega', label: '9. Entrega' },
];

const MISSION_STATUS_PT: Record<Mission['status'], { label: string; color: string }> = {
  pendente: { label: 'Pendente', color: 'text-slate-400' },
  em_andamento: { label: 'Em andamento', color: 'text-sky-400' },
  aguardando_aprovacao: { label: 'Aguardando aprovação', color: 'text-amber-300' },
  pausada: { label: 'Pausada', color: 'text-amber-400' },
  concluida: { label: 'Concluída', color: 'text-emerald-400' },
  erro: { label: 'Erro', color: 'text-red-400' },
  interrompida: { label: 'Interrompida', color: 'text-slate-400' },
};

export function MissionsView({
  state,
  busyAction,
  onStartMission,
  onResumeMission,
  onApproveMission,
  onRejectMission,
  onOpenIde,
}: MissionsViewProps) {
  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [selectedMissionId, setSelectedMissionId] = useState<string | null>(null);

  const projectMissions = state.missions.filter((m) => m.projectId === state.activeProjectId);
  const selectedMission =
    projectMissions.find((m) => m.id === selectedMissionId) ?? projectMissions[0] ?? null;

  const missionHandoffs = selectedMission
    ? state.handoffs.filter((h) => h.missionId === selectedMission.id)
    : [];

  const handleLaunch = async (e: FormEvent) => {
    e.preventDefault();
    if (!objective.trim()) {
      setError('Descreva o objetivo técnico da missão.');
      return;
    }
    setError(null);
    try {
      await onStartMission({ title: title.trim(), objective: objective.trim() });
      setTitle('');
      setObjective('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao executar missão.');
    }
  };

  const activeStageIndex = selectedMission
    ? PIPELINE_STAGES.findIndex((s) => s.id === selectedMission.currentStage)
    : -1;

  return (
    <div className="mx-auto max-w-[1360px] space-y-6">
      <div className="pb-5 border-b border-[#1F2633]">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-100">
          Orquestração e Missões
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Fluxo coordenado real entre Coordenador, Desenvolvedor, Auditor e Documentador com snapshots e controle de aprovação.
        </p>
      </div>

      {/* Quick Launch Form */}
      <section className="rounded-xl border border-[#1F2633] bg-[#0F131A] p-5">
        <form onSubmit={handleLaunch} className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-slate-100">
              Nova Missão Coordenada
            </h2>
            <span className="text-xs text-slate-400">
              Modo atual: <strong className="text-sky-300 capitalize">{state.settings.operationMode}</strong>
              <span className="mx-2 text-slate-600" aria-hidden="true">·</span>
              Execução paralela: <strong className="text-slate-200">{state.settings.allowParallelExecution ? 'Ativa (sem conflito de arquivos)' : 'Sequencial'}</strong>
            </span>
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-4">
              <label htmlFor="quick-mission-title" className="sr-only">
                Título opcional da missão
              </label>
              <input
                id="quick-mission-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Título curto (opcional)"
                className="w-full rounded-lg border border-[#252E3D] bg-[#090B10] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div className="lg:col-span-6">
              <label htmlFor="quick-mission-objective" className="sr-only">
                Descreva o objetivo técnico
              </label>
              <input
                id="quick-mission-objective"
                type="text"
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
                placeholder="Descreva o que deseja construir, corrigir ou auditar neste projeto..."
                className="w-full rounded-lg border border-[#252E3D] bg-[#090B10] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div className="lg:col-span-2">
              <button
                type="submit"
                disabled={busyAction === 'mission'}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-sky-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50 whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5" />
                {busyAction === 'mission' ? 'Executando...' : 'Iniciar Missão'}
              </button>
            </div>
          </div>
        </form>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Missions List */}
        <section className="lg:col-span-4 rounded-xl border border-[#1F2633] bg-[#0F131A] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-slate-100">
              Missões do Projeto ({projectMissions.length})
            </h2>
          </div>

          {projectMissions.length === 0 ? (
            <div className="py-10 text-center space-y-1.5">
              <p className="text-xs font-medium text-slate-300">Nenhuma missão registrada</p>
              <p className="text-xs text-slate-500">
                Descreva um objetivo acima para acionar o Coordenador, Desenvolvedor e Auditor.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {projectMissions.map((m) => {
                const st = MISSION_STATUS_PT[m.status];
                const isSelected = selectedMission?.id === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMissionId(m.id)}
                    className={`w-full text-left rounded-lg border p-3.5 transition-colors ${
                      isSelected
                        ? 'border-sky-500/50 bg-[#141B27]'
                        : 'border-[#1E2532] bg-[#0B0F16] hover:border-[#2C3648]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-xs font-semibold text-slate-100 truncate">
                        {m.title}
                      </span>
                      <span className={`text-[11px] font-medium shrink-0 ${st.color}`}>
                        {st.label}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400 line-clamp-2">{m.objective}</p>
                    <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-500 font-mono tabular-nums">
                      <span>{m.subTasks.length} tarefa(s)</span>
                      <span aria-hidden="true">·</span>
                      <span>{m.tokensUsed.toLocaleString('pt-BR')} tok</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Mission Detail & Inter-Agent Communication */}
        <section className="lg:col-span-8 space-y-5">
          {!selectedMission ? (
            <div className="rounded-xl border border-[#1F2633] bg-[#0F131A] p-10 text-center space-y-2">
              <h2 className="font-display text-base font-semibold text-slate-200">
                Fluxo Multiagente Pronto para Execução
              </h2>
              <p className="text-xs text-slate-400 max-w-lg mx-auto leading-relaxed">
                1. Você descreve o objetivo · 2. Coordenador cria o plano e divide tarefas paralelas sem conflito · 3. Desenvolvedor escreve os códigos com snapshot · 4. Auditor revisa segurança e devolve ajustes se necessário · 5. Documentador sincroniza os 6 arquivos de controle.
              </p>
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-[#1F2633] bg-[#0F131A] p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-100">
                      {selectedMission.title}
                    </h2>
                    <p className="mt-1 text-xs text-slate-400">{selectedMission.objective}</p>
                  </div>

                  <div className="flex items-center gap-2">
                    {(selectedMission.status === 'pausada' || selectedMission.status === 'erro') && (
                      <button
                        type="button"
                        disabled={busyAction === 'resume'}
                        onClick={() => onResumeMission(selectedMission.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50 whitespace-nowrap"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Continuar de Onde Parou
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onOpenIde}
                      className="rounded-lg border border-[#283244] px-3 py-2 text-xs font-medium text-slate-300 hover:bg-[#171E2A] whitespace-nowrap"
                    >
                      Inspecionar Código na IDE
                    </button>
                  </div>
                </div>

                {/* 9-Step Pipeline Strip */}
                <div className="overflow-x-auto pb-1">
                  <ol className="flex items-center gap-1.5 min-w-max">
                    {PIPELINE_STAGES.map((stage, idx) => {
                      const done = selectedMission.status === 'concluida' || idx < activeStageIndex;
                      const current = idx === activeStageIndex && selectedMission.status !== 'concluida';
                      return (
                        <li
                          key={stage.id}
                          className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium border whitespace-nowrap ${
                            current
                              ? 'border-sky-400/60 bg-sky-500/15 text-sky-200'
                              : done
                                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                                : 'border-[#1E2532] bg-[#0B0E14] text-slate-500'
                          }`}
                        >
                          {stage.label}
                        </li>
                      );
                    })}
                  </ol>
                </div>

                {selectedMission.errorMessage && (
                  <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-200 flex items-start gap-2.5">
                    <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">Erro registrado na missão</p>
                      <p className="mt-0.5">{selectedMission.errorMessage}</p>
                    </div>
                  </div>
                )}

                {/* Manual Approval Gate */}
                {selectedMission.pendingApproval && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <ShieldAlert className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                      <div>
                        <h3 className="text-sm font-semibold text-amber-200">
                          Autorização Manual Necessária
                        </h3>
                        <p className="text-xs text-amber-100/80 mt-0.5">
                          {selectedMission.pendingApproval.reason}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {selectedMission.pendingApproval.proposedChanges.map((ch, idx) => (
                        <div key={idx} className="rounded-lg border border-amber-500/25 bg-[#090B10] p-3">
                          <div className="flex items-center justify-between text-xs font-mono">
                            <span className="text-sky-300">{ch.path}</span>
                            <span className="text-amber-300 uppercase">{ch.action}</span>
                          </div>
                          <p className="mt-1 text-xs text-slate-400">{ch.summary}</p>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busyAction === 'approve'}
                        onClick={() => onApproveMission(selectedMission.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Aprovar e Aplicar Alterações
                      </button>
                      <button
                        type="button"
                        onClick={() => onRejectMission(selectedMission.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2 text-xs font-medium text-red-200 hover:bg-red-500/20"
                      >
                        <X className="h-3.5 w-3.5" />
                        Rejeitar
                      </button>
                    </div>
                  </div>
                )}

                {selectedMission.planSummary && (
                  <div className="pt-2 border-t border-[#1D2431] space-y-2">
                    <h3 className="text-xs font-semibold text-slate-300">Plano do Coordenador</h3>
                    <p className="text-xs text-slate-400 leading-relaxed">{selectedMission.planSummary}</p>
                  </div>
                )}

                {selectedMission.subTasks.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-slate-300">Subtarefas Distribuídas</h3>
                    <div className="divide-y divide-[#1D2431] rounded-lg border border-[#1E2634] bg-[#0B0E14]">
                      {selectedMission.subTasks.map((t) => (
                        <div key={t.id} className="p-3 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-slate-200">{t.title}</span>
                            <span className="font-mono text-[11px] text-slate-400">
                              Grupo {t.parallelGroup} · {t.status}
                            </span>
                          </div>
                          <p className="text-slate-400">{t.description}</p>
                          {t.targetFiles.length > 0 && (
                            <p className="font-mono text-[11px] text-sky-400/90">
                              Arquivos: {t.targetFiles.join(', ')}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {selectedMission.auditFindings.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-slate-300">
                      Revisão do Auditor ({selectedMission.auditVerdict})
                    </h3>
                    <div className="space-y-2">
                      {selectedMission.auditFindings.map((f, idx) => (
                        <div key={idx} className="rounded-lg border border-[#242D3D] bg-[#0B0E14] p-3 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono uppercase text-[11px] text-amber-300">
                              Severidade: {f.severity}
                            </span>
                            {f.file && <span className="font-mono text-slate-400">{f.file}</span>}
                          </div>
                          <p className="text-slate-200">{f.description}</p>
                          <p className="text-slate-400">Recomendação: {f.recommendation}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {selectedMission.nextRecommendedMission && (
                  <div className="rounded-lg border border-sky-500/25 bg-sky-500/5 p-3 text-xs text-sky-200">
                    <strong>Próxima missão recomendada pelo Coordenador:</strong>{' '}
                    {selectedMission.nextRecommendedMission}
                  </div>
                )}
              </div>

              {/* Inter-agent Handoff Feed */}
              <div className="rounded-xl border border-[#1F2633] bg-[#0F131A] p-5 space-y-3">
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  Comunicação Entre Agentes ({missionHandoffs.length})
                </h3>
                {missionHandoffs.length === 0 ? (
                  <p className="text-xs text-slate-500">Nenhuma transferência registrada nesta missão.</p>
                ) : (
                  <div className="divide-y divide-[#1D2431]">
                    {missionHandoffs.map((h) => (
                      <div key={h.id} className="py-3 first:pt-0 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 font-medium text-slate-200 capitalize">
                            <span>{h.fromAgent}</span>
                            <ArrowRight className="h-3 w-3 text-sky-400" />
                            <span>{h.toAgent}</span>
                            <span className="text-slate-500 font-normal">· {h.stage}</span>
                          </div>
                          <time className="font-mono text-[11px] text-slate-500">
                            {new Date(h.createdAt).toLocaleTimeString('pt-BR')}
                          </time>
                        </div>
                        <p className="text-slate-300">{h.summary}</p>
                        {h.details && (
                          <p className="text-slate-500 whitespace-pre-wrap">{h.details}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
