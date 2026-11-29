import crypto from 'node:crypto';
import { Type } from '@google/genai';
import type {
  AgentId,
  AuditFinding,
  ChatMessage,
  Mission,
  OperationMode,
  PendingFileChange,
  Project,
  SubTask,
} from '../../src/types/nura';
import {
  checkBudgetAndLoopGuard,
  detectFileConflicts,
  inferLanguageFromPath,
  resolveAgentExecutionConfig,
  syncProjectControlDocs,
  validateProjectRelativePath,
} from '../../src/lib/nuraCore';
import { getProviderAdapter } from '../providers/registry';
import { nuraStorage } from '../storage';

const activeControllers = new Map<string, AbortController>();

const AGENT_SYSTEM_PROMPTS: Record<AgentId, string> = {
  coordenador:
    'Você é o Agente 01 (Coordenador) da central NURA DEV. Responda sempre em português brasileiro claro, técnico e objetivo. Interprete a solicitação do usuário, decomponha em missões bem estruturadas, evite redundâncias e nunca invente execuções ou testes que não ocorreram.',
  desenvolvedor:
    'Você é o Agente 02 (Desenvolvedor) da central NURA DEV. Escreva código TypeScript/JavaScript/HTML/CSS/Python limpo, modular, seguro e completo em português brasileiro para comentários e explicações. Nunca gere stubs vazios ou placeholders fictícios.',
  designer:
    'Você é o Agente 03 (Designer) da central NURA DEV. Atue em arquitetura de interface, acessibilidade WCAG AA, tipografia e experiência do usuário em português brasileiro.',
  depurador:
    'Você é o Agente 04 (Depurador) da central NURA DEV. Analise erros, logs, incompatibilidades e gargalos de desempenho de forma rigorosa em português brasileiro.',
  seguranca:
    'Você é o Agente 05 (Auditor / Segurança) da central NURA DEV. Revise código gerado buscando vulnerabilidades, erros lógicos, caminhos inseguros, dados sensíveis expostos e lacunas de validação. Seja rigoroso, construtivo e objetivo em português brasileiro.',
  testador:
    'Você é o Agente 06 (Testador) da central NURA DEV. Projete cenários de teste verificáveis e identifique riscos de regressão em português brasileiro. Regra absoluta: nunca declare um teste como aprovado sem execução real confirmada.',
  documentador:
    'Você é o Agente 07 (Documentador) da central NURA DEV. Registre decisões arquiteturais, changelogs, pendências e resumos de continuidade de projeto com clareza em português brasileiro.',
  compilador:
    'Você é o Agente 08 (Compilador) da central NURA DEV. Oriente sobre builds, empacotamento e pipelines. Informe sempre com transparência quando a ponte local de compilação estiver desconectada.',
};

function buildIsolatedProjectContext(project: Project): string {
  const sourceFiles = project.files
    .filter((f) => !f.isControlDoc)
    .slice(0, 14)
    .map((f) => `--- ${f.path} (${f.language}) ---\n${f.content.slice(0, 2200)}`)
    .join('\n\n');

  const recentDecisions = project.memory.decisions
    .slice(0, 6)
    .map((d) => `- ${d.title}: ${d.rationale}`)
    .join('\n');

  return [
    `PROJETO ATIVO: ${project.name} (v${project.version})`,
    `DESCRIÇÃO: ${project.description}`,
    `LINGUAGENS: ${project.languages.join(', ')}`,
    `OBJETIVOS: ${project.objectives.join(' | ')}`,
    `RESUMO DE MEMÓRIA ISOLADA: ${project.memory.contextSummary}`,
    recentDecisions ? `DECISÕES ANTERIORES:\n${recentDecisions}` : '',
    project.memory.lastCheckpoint ? `ÚLTIMO CHECKPOINT: ${project.memory.lastCheckpoint}` : '',
    `ARQUIVOS ATUAIS DO PROJETO:\n${sourceFiles || '(Nenhum arquivo de código criado ainda)'}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

function recordTokenUsage(projectId: string, agentId: AgentId, missionId: string | null, tokens: number): void {
  const nowIso = new Date().toISOString();
  nuraStorage.mutate((draft) => {
    draft.totalTokensUsed += tokens;
    const project = draft.projects.find((p) => p.id === projectId);
    if (project) {
      project.tokensUsed += tokens;
      project.updatedAt = nowIso;
    }
    const agent = draft.agents.find((a) => a.id === agentId);
    if (agent) {
      agent.tokensUsed += tokens;
      agent.callsCount += 1;
      agent.lastActiveAt = nowIso;
    }
    if (missionId) {
      const mission = draft.missions.find((m) => m.id === missionId);
      if (mission) {
        mission.tokensUsed += tokens;
        mission.callsMade += 1;
        mission.updatedAt = nowIso;
      }
    }
  });
}

function setAgentRuntimeStatus(
  agentId: AgentId,
  status: 'disponivel' | 'executando' | 'pausado' | 'aguardando_aprovacao' | 'erro' | 'nao_conectado',
  missionId: string | null,
  summary: string | null
): void {
  nuraStorage.mutate((draft) => {
    const agent = draft.agents.find((a) => a.id === agentId);
    if (agent) {
      agent.status = status;
      agent.currentMissionId = missionId;
      agent.currentTaskSummary = summary;
      agent.lastActiveAt = new Date().toISOString();
    }
  });
}

function addHandoff(
  projectId: string,
  missionId: string,
  fromAgent: AgentId | 'usuario',
  toAgent: AgentId | 'usuario',
  stage: Mission['currentStage'],
  summary: string,
  details?: string
): void {
  nuraStorage.mutate((draft) => {
    draft.handoffs.unshift({
      id: `hoff-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      projectId,
      missionId,
      fromAgent,
      toAgent,
      stage,
      summary,
      details,
      createdAt: new Date().toISOString(),
    });
    if (draft.handoffs.length > 250) {
      draft.handoffs = draft.handoffs.slice(0, 250);
    }
  });
}

function refreshDocsForProject(projectId: string): void {
  const nowIso = new Date().toISOString();
  nuraStorage.mutate((draft) => {
    const idx = draft.projects.findIndex((p) => p.id === projectId);
    if (idx === -1) return;
    const projectMissions = draft.missions.filter((m) => m.projectId === projectId);
    draft.projects[idx] = syncProjectControlDocs(draft.projects[idx], projectMissions, draft.agents, nowIso);
  });
}

export async function sendAgentChatMessage(params: {
  projectId: string;
  agentId: AgentId;
  message: string;
}): Promise<{ userMessage: ChatMessage; assistantMessage: ChatMessage }> {
  const state = nuraStorage.getState();
  const project = state.projects.find((p) => p.id === params.projectId);
  if (!project) {
    throw new Error('Projeto não encontrado.');
  }
  const agent = state.agents.find((a) => a.id === params.agentId);
  if (!agent) {
    throw new Error('Agente não encontrado.');
  }
  if (agent.status === 'pausado') {
    throw new Error(`O agente ${agent.name} está pausado. Clique em Iniciar para retomar o atendimento.`);
  }
  if (agent.providerId !== 'gemini') {
    throw new Error(
      `O provedor "${agent.providerId}" selecionado para ${agent.name} não está conectado. Altere o provedor para Google Gemini nas configurações do agente.`
    );
  }

  const guard = checkBudgetAndLoopGuard({
    totalTokensUsed: state.totalTokensUsed,
    missionCallsMade: 0,
    reviewCycles: 0,
    settings: state.settings,
  });
  if (!guard.allowed) {
    throw new Error(guard.reason);
  }

  const provider = getProviderAdapter('gemini');
  if (!provider || !provider.isConfigured()) {
    throw new Error(
      'API Gemini não configurada no servidor. Configure GEMINI_API_KEY em Settings > Secrets.'
    );
  }

  const nowIso = new Date().toISOString();
  const userMsg: ChatMessage = {
    id: `msg-${Date.now()}-u-${crypto.randomBytes(2).toString('hex')}`,
    projectId: project.id,
    agentId: agent.id,
    role: 'user',
    content: params.message.trim(),
    createdAt: nowIso,
  };

  nuraStorage.mutate((draft) => {
    draft.chats.push(userMsg);
  });

  const history = state.chats
    .filter((c) => c.projectId === project.id && c.agentId === agent.id && c.id !== userMsg.id && !c.error)
    .slice(-10)
    .map((c) => ({
      role: (c.role === 'assistant' ? 'model' : 'user') as 'user' | 'model',
      text: c.content,
    }));

  const execConfig = resolveAgentExecutionConfig(
    state.settings.operationMode,
    agent.id,
    agent.modelId,
    state.settings
  );

  setAgentRuntimeStatus(agent.id, 'executando', null, 'Respondendo chat individual');

  try {
    const contextHeader = buildIsolatedProjectContext(project);
    const result = await provider.generate({
      modelId: execConfig.modelId,
      thinkingLevel: execConfig.thinkingLevel,
      systemInstruction: `${AGENT_SYSTEM_PROMPTS[agent.id]}\n\nContexto isolado exclusivo deste projeto:\n${contextHeader}`,
      history,
      prompt: params.message.trim(),
    });

    recordTokenUsage(project.id, agent.id, null, result.totalTokens);

    const assistantMsg: ChatMessage = {
      id: `msg-${Date.now()}-a-${crypto.randomBytes(2).toString('hex')}`,
      projectId: project.id,
      agentId: agent.id,
      role: 'assistant',
      content: result.text || 'Sem resposta textual retornada pelo modelo.',
      createdAt: new Date().toISOString(),
      modelUsed: result.modelUsed,
      tokensUsed: result.totalTokens,
    };

    nuraStorage.mutate((draft) => {
      draft.chats.push(assistantMsg);
    });

    nuraStorage.logActivity({
      projectId: project.id,
      agentId: agent.id,
      level: 'sucesso',
      action: `Chat respondido por ${agent.name}`,
      details: `Modelo ${result.modelUsed} · ${result.totalTokens} tokens reais`,
      tokensUsed: result.totalTokens,
    });

    setAgentRuntimeStatus(agent.id, 'disponivel', null, null);

    return { userMessage: userMsg, assistantMessage: assistantMsg };
  } catch (error) {
    const errText = error instanceof Error ? error.message : 'Erro desconhecido ao consultar Gemini.';
    const errorMsg: ChatMessage = {
      id: `msg-${Date.now()}-e-${crypto.randomBytes(2).toString('hex')}`,
      projectId: project.id,
      agentId: agent.id,
      role: 'assistant',
      content: `Erro operacional: ${errText}`,
      createdAt: new Date().toISOString(),
      error: true,
    };
    nuraStorage.mutate((draft) => {
      draft.chats.push(errorMsg);
    });
    nuraStorage.logActivity({
      projectId: project.id,
      agentId: agent.id,
      level: 'erro',
      action: `Falha no chat de ${agent.name}`,
      details: errText,
    });
    setAgentRuntimeStatus(agent.id, 'erro', null, errText);
    throw new Error(errText);
  }
}

export function pauseAllOperations(): void {
  for (const [, controller] of activeControllers.entries()) {
    controller.abort();
  }
  activeControllers.clear();

  nuraStorage.mutate((draft) => {
    draft.globalPaused = true;
    for (const agent of draft.agents) {
      if (agent.status === 'executando') {
        agent.status = 'pausado';
        agent.currentTaskSummary = 'Pausado globalmente';
      }
    }
    for (const mission of draft.missions) {
      if (mission.status === 'em_andamento') {
        mission.status = 'pausada';
        mission.checkpointNote = 'Missão pausada manualmente pelo controle global. Pronta para retomada.';
        mission.updatedAt = new Date().toISOString();
      }
    }
  });

  const activeProjectId = nuraStorage.getState().activeProjectId;
  nuraStorage.logActivity({
    projectId: activeProjectId,
    agentId: 'usuario',
    level: 'aviso',
    action: 'Todas as operações foram pausadas',
    details: 'Interrupção segura acionada pelo usuário no painel de comando.',
  });
}

export function resumeGlobalOperations(): void {
  nuraStorage.mutate((draft) => {
    draft.globalPaused = false;
    for (const agent of draft.agents) {
      if (agent.status === 'pausado') {
        agent.status = agent.id === 'compilador' ? 'nao_conectado' : 'disponivel';
        agent.currentTaskSummary = null;
      }
    }
  });
}

function applyFileChangesToProject(
  projectId: string,
  missionId: string,
  changes: PendingFileChange[],
  author: AgentId
): string[] {
  const appliedPaths: string[] = [];
  const state = nuraStorage.getState();

  if (state.settings.autoSnapshotBeforeWrite && changes.length > 0) {
    nuraStorage.createSnapshot(
      projectId,
      `Pré-alteração da missão (${changes.length} arquivo${changes.length > 1 ? 's' : ''})`,
      author,
      missionId
    );
  }

  const nowIso = new Date().toISOString();
  nuraStorage.mutate((draft) => {
    const project = draft.projects.find((p) => p.id === projectId);
    if (!project) return;

    for (const change of changes) {
      const check = validateProjectRelativePath(change.path);
      if (!check.valid) continue;

      const existingIdx = project.files.findIndex((f) => f.path === check.normalized);
      const fileObj = {
        path: check.normalized,
        content: change.content,
        language: inferLanguageFromPath(check.normalized),
        updatedAt: nowIso,
        updatedBy: author,
        isControlDoc: false,
      };
      if (existingIdx >= 0) {
        project.files[existingIdx] = fileObj;
      } else {
        project.files.push(fileObj);
      }
      appliedPaths.push(check.normalized);
    }

    project.updatedAt = nowIso;
  });

  return appliedPaths;
}

interface CoordinatorPlanOutput {
  title: string;
  planSummary: string;
  architectureNote: string;
  subTasks: Array<{
    title: string;
    description: string;
    targetFiles: string[];
    parallelGroup: number;
  }>;
  nextRecommendedMission: string;
}

interface DeveloperOutput {
  summary: string;
  decisionTitle: string;
  decisionRationale: string;
  files: Array<{
    path: string;
    action: 'create' | 'update';
    content: string;
    summary: string;
  }>;
}

interface AuditorOutput {
  verdict: 'aprovado' | 'ajustes_necessarios';
  summary: string;
  findings: AuditFinding[];
}

export async function runOrResumeMission(params: {
  projectId: string;
  objective?: string;
  title?: string;
  missionId?: string;
  approvedChanges?: boolean;
}): Promise<Mission> {
  const initialState = nuraStorage.getState();
  if (initialState.globalPaused) {
    resumeGlobalOperations();
  }

  const project = initialState.projects.find((p) => p.id === params.projectId);
  if (!project) {
    throw new Error('Projeto não encontrado.');
  }

  const provider = getProviderAdapter('gemini');
  if (!provider || !provider.isConfigured()) {
    throw new Error('API Gemini não está configurada no servidor (GEMINI_API_KEY ausente).');
  }

  const nowIso = new Date().toISOString();
  let missionId = params.missionId;

  if (!missionId) {
    if (!params.objective || !params.objective.trim()) {
      throw new Error('Descreva o objetivo da missão antes de iniciar.');
    }
    const newMission: Mission = {
      id: `mis-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      projectId: project.id,
      title: params.title?.trim() || params.objective.trim().slice(0, 68),
      objective: params.objective.trim(),
      status: 'em_andamento',
      currentStage: 'solicitacao',
      mode: initialState.settings.operationMode,
      createdAt: nowIso,
      updatedAt: nowIso,
      subTasks: [],
      auditVerdict: 'pendente',
      auditFindings: [],
      reviewCycles: 0,
      tokensUsed: 0,
      callsMade: 0,
    };
    missionId = newMission.id;
    nuraStorage.mutate((draft) => {
      draft.missions.unshift(newMission);
      const proj = draft.projects.find((p) => p.id === project.id);
      if (proj) {
        proj.memory.lastMissionId = newMission.id;
      }
    });

    addHandoff(
      project.id,
      missionId,
      'usuario',
      'coordenador',
      'solicitacao',
      'Nova solicitação recebida para análise e planejamento',
      newMission.objective
    );
    nuraStorage.logActivity({
      projectId: project.id,
      missionId,
      agentId: 'usuario',
      level: 'info',
      action: `Missão criada: ${newMission.title}`,
      details: `Modo de operação: ${newMission.mode}`,
    });
  } else {
    nuraStorage.mutate((draft) => {
      const m = draft.missions.find((x) => x.id === missionId);
      if (m) {
        m.status = 'em_andamento';
        m.errorMessage = undefined;
        m.updatedAt = new Date().toISOString();
      }
    });
  }

  const controller = new AbortController();
  activeControllers.set(missionId, controller);

  const checkGuards = (): void => {
    const curState = nuraStorage.getState();
    if (curState.globalPaused || controller.signal.aborted) {
      throw new Error('PAUSED_BY_USER');
    }
    const curMission = curState.missions.find((m) => m.id === missionId)!;
    const guard = checkBudgetAndLoopGuard({
      totalTokensUsed: curState.totalTokensUsed,
      missionCallsMade: curMission.callsMade,
      reviewCycles: curMission.reviewCycles,
      settings: curState.settings,
    });
    if (!guard.allowed) {
      throw new Error(guard.reason ?? 'Limite de segurança atingido.');
    }
  };

  try {
    // STEP 1 & 2: COORDENADOR (Planning & Sub-mission distribution)
    let state = nuraStorage.getState();
    let mission = state.missions.find((m) => m.id === missionId)!;
    const mode: OperationMode = state.settings.operationMode;

    if (mission.subTasks.length === 0) {
      checkGuards();
      nuraStorage.mutate((draft) => {
        const m = draft.missions.find((x) => x.id === missionId)!;
        m.currentStage = 'planejamento';
        m.updatedAt = new Date().toISOString();
      });

      const coordAgent = state.agents.find((a) => a.id === 'coordenador')!;
      const coordExec = resolveAgentExecutionConfig(mode, 'coordenador', coordAgent.modelId, state.settings);
      setAgentRuntimeStatus('coordenador', 'executando', missionId, `Planejando: ${mission.title}`);

      const freshProject = state.projects.find((p) => p.id === project.id)!;
      const planRes = await provider.generate({
        modelId: coordExec.modelId,
        thinkingLevel: coordExec.thinkingLevel,
        signal: controller.signal,
        systemInstruction: AGENT_SYSTEM_PROMPTS.coordenador,
        prompt: [
          buildIsolatedProjectContext(freshProject),
          `OBJETIVO DA MISSÃO: ${mission.objective}`,
          'Crie um plano objetivo em JSON com 1 a 3 subtarefas técnicas executáveis pelo Desenvolvedor. Use parallelGroup = 1 para tarefas independentes sem conflito de arquivos e parallelGroup = 2 para tarefas dependentes.',
        ].join('\n\n'),
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            planSummary: { type: Type.STRING },
            architectureNote: { type: Type.STRING },
            subTasks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  description: { type: Type.STRING },
                  targetFiles: { type: Type.ARRAY, items: { type: Type.STRING } },
                  parallelGroup: { type: Type.INTEGER },
                },
                required: ['title', 'description', 'targetFiles', 'parallelGroup'],
              },
            },
            nextRecommendedMission: { type: Type.STRING },
          },
          required: ['title', 'planSummary', 'architectureNote', 'subTasks', 'nextRecommendedMission'],
        },
      });

      recordTokenUsage(project.id, 'coordenador', missionId, planRes.totalTokens);

      const parsedPlan = JSON.parse(planRes.text) as CoordinatorPlanOutput;
      const sanitizedTasks: SubTask[] = (parsedPlan.subTasks || []).slice(0, 3).map((t, idx) => ({
        id: `task-${idx + 1}-${crypto.randomBytes(2).toString('hex')}`,
        title: t.title || `Subtarefa ${idx + 1}`,
        description: t.description || mission.objective,
        assignedAgent: 'desenvolvedor',
        targetFiles: (t.targetFiles || [])
          .map((fp) => validateProjectRelativePath(fp))
          .filter((r) => r.valid)
          .map((r) => r.normalized),
        parallelGroup: typeof t.parallelGroup === 'number' && t.parallelGroup > 0 ? t.parallelGroup : idx + 1,
        status: 'pendente',
      }));

      // Resolve any accidental file conflicts in the same parallel group automatically
      const conflicts = detectFileConflicts(sanitizedTasks);
      if (conflicts.length > 0) {
        sanitizedTasks.forEach((task, idx) => {
          task.parallelGroup = idx + 1;
        });
      }

      nuraStorage.mutate((draft) => {
        const m = draft.missions.find((x) => x.id === missionId)!;
        m.title = parsedPlan.title || m.title;
        m.planSummary = parsedPlan.planSummary;
        m.subTasks = sanitizedTasks;
        m.nextRecommendedMission = parsedPlan.nextRecommendedMission;
        m.currentStage = 'distribuicao';
        m.checkpointNote = `Plano concluído pelo Coordenador (${sanitizedTasks.length} subtarefas).`;
        m.updatedAt = new Date().toISOString();

        const proj = draft.projects.find((p) => p.id === project.id);
        if (proj && parsedPlan.architectureNote) {
          proj.memory.architectureNotes.unshift(parsedPlan.architectureNote);
          proj.memory.architectureNotes = proj.memory.architectureNotes.slice(0, 12);
          proj.memory.lastCheckpoint = m.checkpointNote;
        }
      });

      setAgentRuntimeStatus('coordenador', 'disponivel', null, null);
      addHandoff(
        project.id,
        missionId,
        'coordenador',
        'desenvolvedor',
        'distribuicao',
        `Plano estruturado em ${sanitizedTasks.length} subtarefa(s)`,
        parsedPlan.planSummary
      );
      nuraStorage.logActivity({
        projectId: project.id,
        missionId,
        agentId: 'coordenador',
        level: 'sucesso',
        action: 'Coordenador estruturou o plano da missão',
        details: `${sanitizedTasks.length} subtarefa(s) distribuída(s) · ${planRes.totalTokens} tokens`,
        tokensUsed: planRes.totalTokens,
      });
      refreshDocsForProject(project.id);
    }

    // STEP 3: APPLY PENDING MANUAL APPROVAL IF USER JUST APPROVED
    state = nuraStorage.getState();
    mission = state.missions.find((m) => m.id === missionId)!;

    let proposedChanges: PendingFileChange[] = [];
    if (mission.pendingApproval && params.approvedChanges) {
      proposedChanges = mission.pendingApproval.proposedChanges;
      const applied = applyFileChangesToProject(project.id, missionId, proposedChanges, 'desenvolvedor');
      nuraStorage.mutate((draft) => {
        const m = draft.missions.find((x) => x.id === missionId)!;
        m.pendingApproval = undefined;
        m.subTasks.forEach((t) => {
          if (t.status !== 'concluida') t.status = 'concluida';
        });
        m.checkpointNote = `Alterações aprovadas e aplicadas em: ${applied.join(', ') || 'nenhum arquivo'}.`;
        m.updatedAt = new Date().toISOString();
      });
      nuraStorage.logActivity({
        projectId: project.id,
        missionId,
        agentId: 'usuario',
        level: 'sucesso',
        action: 'Alterações aprovadas manualmente',
        details: `Arquivos gravados com snapshot prévio: ${applied.join(', ')}`,
      });
    } else if (mission.subTasks.some((t) => t.status !== 'concluida')) {
      // STEP 4 & 5: DESENVOLVEDOR (Implement tasks — parallel by group when allowed)
      checkGuards();
      nuraStorage.mutate((draft) => {
        const m = draft.missions.find((x) => x.id === missionId)!;
        m.currentStage = 'implementacao';
        m.updatedAt = new Date().toISOString();
      });

      const devAgent = state.agents.find((a) => a.id === 'desenvolvedor')!;
      const devExec = resolveAgentExecutionConfig(mode, 'desenvolvedor', devAgent.modelId, state.settings);
      setAgentRuntimeStatus('desenvolvedor', 'executando', missionId, `Implementando: ${mission.title}`);

      const pendingTasks = mission.subTasks.filter((t) => t.status !== 'concluida');
      const groupNumbers = Array.from(new Set(pendingTasks.map((t) => t.parallelGroup))).sort((a, b) => a - b);

      const collectedChanges: PendingFileChange[] = [];

      for (const groupNum of groupNumbers) {
        checkGuards();
        const groupTasks = pendingTasks.filter((t) => t.parallelGroup === groupNum);
        const runParallel = state.settings.allowParallelExecution && groupTasks.length > 1;

        const runOneTask = async (task: SubTask): Promise<DeveloperOutput> => {
          nuraStorage.mutate((draft) => {
            const m = draft.missions.find((x) => x.id === missionId)!;
            const t = m.subTasks.find((s) => s.id === task.id);
            if (t) t.status = 'executando';
          });

          const latestProject = nuraStorage.getState().projects.find((p) => p.id === project.id)!;
          const devRes = await provider.generate({
            modelId: devExec.modelId,
            thinkingLevel: devExec.thinkingLevel,
            signal: controller.signal,
            systemInstruction: AGENT_SYSTEM_PROMPTS.desenvolvedor,
            prompt: [
              buildIsolatedProjectContext(latestProject),
              `MISSÃO: ${mission.title}`,
              `SUBTAREFA: ${task.title}\n${task.description}`,
              `ARQUIVOS ALVO SUGERIDOS: ${task.targetFiles.join(', ') || 'Defina caminhos relativos limpos sob src/'}`,
              'Retorne JSON válido com o conteúdo completo dos arquivos a criar ou atualizar (caminhos relativos ao projeto, nunca use ".." ou caminhos absolutos).',
            ].join('\n\n'),
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING },
                decisionTitle: { type: Type.STRING },
                decisionRationale: { type: Type.STRING },
                files: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      path: { type: Type.STRING },
                      action: { type: Type.STRING },
                      content: { type: Type.STRING },
                      summary: { type: Type.STRING },
                    },
                    required: ['path', 'action', 'content', 'summary'],
                  },
                },
              },
              required: ['summary', 'decisionTitle', 'decisionRationale', 'files'],
            },
          });

          recordTokenUsage(project.id, 'desenvolvedor', missionId, devRes.totalTokens);
          const parsed = JSON.parse(devRes.text) as DeveloperOutput;

          nuraStorage.mutate((draft) => {
            const m = draft.missions.find((x) => x.id === missionId)!;
            const t = m.subTasks.find((s) => s.id === task.id);
            if (t) {
              t.status = devExec.requiresApproval ? 'pausada' : 'concluida';
              t.outputSummary = parsed.summary;
            }
            const proj = draft.projects.find((p) => p.id === project.id);
            if (proj && parsed.decisionTitle) {
              proj.memory.decisions.unshift({
                id: `dec-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
                title: parsed.decisionTitle,
                rationale: parsed.decisionRationale || parsed.summary,
                author: 'desenvolvedor',
                createdAt: new Date().toISOString(),
              });
              proj.memory.decisions = proj.memory.decisions.slice(0, 30);
            }
          });

          return parsed;
        };

        const outputs = runParallel
          ? await Promise.all(groupTasks.map((t) => runOneTask(t)))
          : await groupTasks.reduce<Promise<DeveloperOutput[]>>(async (accP, t) => {
              const acc = await accP;
              acc.push(await runOneTask(t));
              return acc;
            }, Promise.resolve([]));

        for (const out of outputs) {
          for (const f of out.files || []) {
            const check = validateProjectRelativePath(f.path);
            if (check.valid) {
              collectedChanges.push({
                path: check.normalized,
                action: f.action === 'update' ? 'update' : 'create',
                content: f.content,
                summary: f.summary,
              });
            }
          }
        }
      }

      setAgentRuntimeStatus('desenvolvedor', 'disponivel', null, null);

      // MANUAL APPROVAL GATE
      if (devExec.requiresApproval && collectedChanges.length > 0) {
        nuraStorage.mutate((draft) => {
          const m = draft.missions.find((x) => x.id === missionId)!;
          m.status = 'aguardando_aprovacao';
          m.pendingApproval = {
            reason:
              mode === 'manual'
                ? 'Modo Manual ativo: revise e autorize as alterações propostas antes de gravar no projeto.'
                : 'Configuração de segurança exige aprovação explícita antes de gravar alterações.',
            requestedAt: new Date().toISOString(),
            proposedChanges: collectedChanges,
            criticalOperation: false,
          };
          m.checkpointNote = `Aguardando autorização humana para aplicar ${collectedChanges.length} arquivo(s).`;
          m.updatedAt = new Date().toISOString();
        });
        setAgentRuntimeStatus('desenvolvedor', 'aguardando_aprovacao', missionId, 'Aguardando aprovação manual');
        addHandoff(
          project.id,
          missionId,
          'desenvolvedor',
          'usuario',
          'implementacao',
          `Solicitação de aprovação para ${collectedChanges.length} arquivo(s)`,
          collectedChanges.map((c) => `${c.action.toUpperCase()}: ${c.path}`).join('\n')
        );
        nuraStorage.logActivity({
          projectId: project.id,
          missionId,
          agentId: 'desenvolvedor',
          level: 'aviso',
          action: 'Aprovação manual solicitada antes de alterar arquivos',
          details: collectedChanges.map((c) => c.path).join(', '),
        });
        refreshDocsForProject(project.id);
        return nuraStorage.getState().missions.find((m) => m.id === missionId)!;
      }

      proposedChanges = collectedChanges;
      const appliedPaths = applyFileChangesToProject(project.id, missionId, proposedChanges, 'desenvolvedor');
      addHandoff(
        project.id,
        missionId,
        'desenvolvedor',
        'seguranca',
        'auditoria',
        `Implementação aplicada em ${appliedPaths.length} arquivo(s); enviado ao Auditor`,
        appliedPaths.join(', ')
      );
      nuraStorage.logActivity({
        projectId: project.id,
        missionId,
        agentId: 'desenvolvedor',
        level: 'sucesso',
        action: 'Desenvolvedor aplicou alterações com snapshot',
        details: appliedPaths.join(', ') || 'Sem arquivos modificados',
      });
    }

    // STEP 6 & 7: AUDITOR (Security & Code Review + Bounded Revision Loop back to Desenvolvedor)
    state = nuraStorage.getState();
    mission = state.missions.find((m) => m.id === missionId)!;
    const auditorExec = resolveAgentExecutionConfig(
      mode,
      'seguranca',
      state.agents.find((a) => a.id === 'seguranca')?.modelId,
      state.settings
    );

    let auditPassed = false;
    while (!auditPassed) {
      checkGuards();
      nuraStorage.mutate((draft) => {
        const m = draft.missions.find((x) => x.id === missionId)!;
        m.currentStage = 'auditoria';
        m.updatedAt = new Date().toISOString();
      });
      setAgentRuntimeStatus('seguranca', 'executando', missionId, `Auditando: ${mission.title}`);

      const latestProject = nuraStorage.getState().projects.find((p) => p.id === project.id)!;
      const auditRes = await provider.generate({
        modelId: auditorExec.modelId,
        thinkingLevel: auditorExec.thinkingLevel,
        signal: controller.signal,
        systemInstruction: AGENT_SYSTEM_PROMPTS.seguranca,
        prompt: [
          buildIsolatedProjectContext(latestProject),
          `MISSÃO EM AUDITORIA: ${mission.title}\nOBJETIVO: ${mission.objective}`,
          'Revise o código atual do projeto verificando segurança, tratamento de erros, tipagem e aderência ao objetivo. Retorne JSON com verdict ("aprovado" ou "ajustes_necessarios"), summary e findings.',
        ].join('\n\n'),
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            verdict: { type: Type.STRING },
            summary: { type: Type.STRING },
            findings: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  severity: { type: Type.STRING },
                  file: { type: Type.STRING },
                  description: { type: Type.STRING },
                  recommendation: { type: Type.STRING },
                },
                required: ['severity', 'description', 'recommendation'],
              },
            },
          },
          required: ['verdict', 'summary', 'findings'],
        },
      });

      recordTokenUsage(project.id, 'seguranca', missionId, auditRes.totalTokens);
      const auditOut = JSON.parse(auditRes.text) as AuditorOutput;
      const verdict: 'aprovado' | 'ajustes_necessarios' =
        auditOut.verdict === 'ajustes_necessarios' ? 'ajustes_necessarios' : 'aprovado';

      nuraStorage.mutate((draft) => {
        const m = draft.missions.find((x) => x.id === missionId)!;
        m.auditVerdict = verdict;
        m.auditFindings = (auditOut.findings || []).map((f) => ({
          severity:
            f.severity === 'critica' || f.severity === 'alta' || f.severity === 'media' ? f.severity : 'baixa',
          file: f.file,
          description: f.description,
          recommendation: f.recommendation,
        }));
        m.updatedAt = new Date().toISOString();

        const proj = draft.projects.find((p) => p.id === project.id);
        if (proj) {
          proj.technicalReports.unshift({
            id: `rep-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            title: `Auditoria: ${m.title}`,
            summary: `${verdict === 'aprovado' ? 'Aprovado' : 'Ajustes solicitados'} — ${auditOut.summary}`,
            author: 'seguranca',
            createdAt: new Date().toISOString(),
          });
          proj.technicalReports = proj.technicalReports.slice(0, 30);
        }
      });

      setAgentRuntimeStatus('seguranca', 'disponivel', null, null);
      nuraStorage.logActivity({
        projectId: project.id,
        missionId,
        agentId: 'seguranca',
        level: verdict === 'aprovado' ? 'sucesso' : 'aviso',
        action: `Auditor finalizou revisão (${verdict})`,
        details: `${auditOut.summary} · ${auditRes.totalTokens} tokens`,
        tokensUsed: auditRes.totalTokens,
      });

      const currentMission = nuraStorage.getState().missions.find((m) => m.id === missionId)!;
      const hasCriticalOrHigh = currentMission.auditFindings.some(
        (f) => f.severity === 'critica' || f.severity === 'alta'
      );

      if (verdict === 'ajustes_necessarios' && hasCriticalOrHigh && currentMission.reviewCycles < auditorExec.maxReviewCycles) {
        nuraStorage.mutate((draft) => {
          const m = draft.missions.find((x) => x.id === missionId)!;
          m.reviewCycles += 1;
          m.currentStage = 'revisao';
        });

        addHandoff(
          project.id,
          missionId,
          'seguranca',
          'desenvolvedor',
          'revisao',
          `Achados críticos/altos devolvidos para correção (ciclo ${currentMission.reviewCycles + 1})`,
          currentMission.auditFindings.map((f) => `[${f.severity}] ${f.description}`).join('\n')
        );

        // Desenvolvedor performs targeted fix cycle
        checkGuards();
        const devExec = resolveAgentExecutionConfig(
          mode,
          'desenvolvedor',
          nuraStorage.getState().agents.find((a) => a.id === 'desenvolvedor')?.modelId,
          nuraStorage.getState().settings
        );
        setAgentRuntimeStatus('desenvolvedor', 'executando', missionId, 'Aplicando correções da auditoria');

        const fixProject = nuraStorage.getState().projects.find((p) => p.id === project.id)!;
        const fixRes = await provider.generate({
          modelId: devExec.modelId,
          thinkingLevel: devExec.thinkingLevel,
          signal: controller.signal,
          systemInstruction: AGENT_SYSTEM_PROMPTS.desenvolvedor,
          prompt: [
            buildIsolatedProjectContext(fixProject),
            'O Auditor apontou os seguintes problemas para correção obrigatória:',
            JSON.stringify(currentMission.auditFindings, null, 2),
            'Corrija os arquivos afetados e retorne JSON no mesmo formato de arquivos completos.',
          ].join('\n\n'),
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              decisionTitle: { type: Type.STRING },
              decisionRationale: { type: Type.STRING },
              files: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    path: { type: Type.STRING },
                    action: { type: Type.STRING },
                    content: { type: Type.STRING },
                    summary: { type: Type.STRING },
                  },
                  required: ['path', 'action', 'content', 'summary'],
                },
              },
            },
            required: ['summary', 'decisionTitle', 'decisionRationale', 'files'],
          },
        });

        recordTokenUsage(project.id, 'desenvolvedor', missionId, fixRes.totalTokens);
        const fixParsed = JSON.parse(fixRes.text) as DeveloperOutput;
        const fixChanges: PendingFileChange[] = (fixParsed.files || [])
          .filter((f) => validateProjectRelativePath(f.path).valid)
          .map((f) => ({
            path: validateProjectRelativePath(f.path).normalized,
            action: f.action === 'update' ? 'update' : 'create',
            content: f.content,
            summary: f.summary,
          }));
        applyFileChangesToProject(project.id, missionId, fixChanges, 'desenvolvedor');
        setAgentRuntimeStatus('desenvolvedor', 'disponivel', null, null);
        addHandoff(
          project.id,
          missionId,
          'desenvolvedor',
          'seguranca',
          'auditoria',
          'Correções aplicadas e reenviadas para reauditoria',
          fixParsed.summary
        );
      } else {
        auditPassed = true;
      }
    }

    // STEP 8: TESTADOR (Honest verification — never fakes passing tests)
    nuraStorage.mutate((draft) => {
      const m = draft.missions.find((x) => x.id === missionId)!;
      m.currentStage = 'testes';
      const proj = draft.projects.find((p) => p.id === project.id);
      if (proj) {
        proj.testRecords.unshift({
          id: `tst-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          name: `Verificação da missão: ${m.title}`,
          status: 'nao_executado',
          details:
            'Testes automatizados do projeto não foram executados porque o serviço local de execução (Windows/Linux) está desconectado. Código revisado estaticamente pelo Auditor.',
          executedAt: new Date().toISOString(),
        });
        proj.testRecords = proj.testRecords.slice(0, 30);
      }
    });
    addHandoff(
      project.id,
      missionId,
      'seguranca',
      'testador',
      'testes',
      'Registro honesto de verificação de testes',
      'Ambiente de execução local desconectado — nenhum teste foi marcado como aprovado sem execução real.'
    );

    // STEP 9 & 10: DOCUMENTADOR & COORDENADOR FINAL DELIVERY
    nuraStorage.mutate((draft) => {
      const m = draft.missions.find((x) => x.id === missionId)!;
      m.currentStage = 'documentacao';
      m.updatedAt = new Date().toISOString();
    });

    nuraStorage.mutate((draft) => {
      const m = draft.missions.find((x) => x.id === missionId)!;
      const proj = draft.projects.find((p) => p.id === project.id);
      if (proj) {
        proj.memory.contextSummary = `Última missão concluída: "${m.title}". ${m.planSummary ?? ''}`.trim();
        proj.memory.lastCheckpoint = `Missão "${m.title}" concluída com auditoria (${m.auditVerdict}). Próxima missão sugerida: ${m.nextRecommendedMission ?? 'Definir próximo incremento'}.`;
        if (m.nextRecommendedMission) {
          proj.memory.pendingItems = [
            m.nextRecommendedMission,
            ...proj.memory.pendingItems.filter((item) => item !== m.nextRecommendedMission),
          ].slice(0, 8);
        }
      }
      m.currentStage = 'entrega';
      m.status = 'concluida';
      m.completedAt = new Date().toISOString();
      m.checkpointNote = `Entrega finalizada e 6 documentos de controle sincronizados.`;
      m.updatedAt = new Date().toISOString();
    });

    refreshDocsForProject(project.id);

    const finishedMission = nuraStorage.getState().missions.find((m) => m.id === missionId)!;
    addHandoff(
      project.id,
      missionId,
      'coordenador',
      'usuario',
      'entrega',
      `Missão concluída e documentação atualizada`,
      finishedMission.nextRecommendedMission
        ? `Próxima missão recomendada: ${finishedMission.nextRecommendedMission}`
        : 'Documentos AGENTS.md, PROGRESSO.md, MISSOES.md, CHANGELOG.md, RELATORIO_TESTES.md e CONTEXTO_PROJETO.md atualizados.'
    );

    nuraStorage.logActivity({
      projectId: project.id,
      missionId,
      agentId: 'documentador',
      level: 'sucesso',
      action: 'Documentação de controle sincronizada',
      details: '6 arquivos de controle atualizados com o estado real do projeto.',
    });

    return finishedMission;
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : 'Erro inesperado na orquestração.';
    if (rawMsg === 'PAUSED_BY_USER') {
      nuraStorage.mutate((draft) => {
        const m = draft.missions.find((x) => x.id === missionId);
        if (m && m.status === 'em_andamento') {
          m.status = 'pausada';
          m.checkpointNote = 'Missão pausada. Clique em "Continuar de Onde Parou" para retomar.';
          m.updatedAt = new Date().toISOString();
        }
      });
      refreshDocsForProject(project.id);
      return nuraStorage.getState().missions.find((m) => m.id === missionId)!;
    }

    nuraStorage.mutate((draft) => {
      const m = draft.missions.find((x) => x.id === missionId);
      if (m) {
        m.status = 'erro';
        m.errorMessage = rawMsg;
        m.checkpointNote = `Interrompida por erro: ${rawMsg}`;
        m.updatedAt = new Date().toISOString();
      }
      for (const a of draft.agents) {
        if (a.currentMissionId === missionId && a.status === 'executando') {
          a.status = 'disponivel';
          a.currentMissionId = null;
          a.currentTaskSummary = null;
        }
      }
    });

    nuraStorage.logActivity({
      projectId: project.id,
      missionId,
      agentId: 'sistema',
      level: 'erro',
      action: 'Falha na execução da missão',
      details: rawMsg,
    });
    refreshDocsForProject(project.id);
    throw new Error(rawMsg);
  } finally {
    activeControllers.delete(missionId);
  }
}

export function rejectPendingApproval(missionId: string): Mission {
  const state = nuraStorage.getState();
  const mission = state.missions.find((m) => m.id === missionId);
  if (!mission) {
    throw new Error('Missão não encontrada.');
  }

  nuraStorage.mutate((draft) => {
    const m = draft.missions.find((x) => x.id === missionId)!;
    m.pendingApproval = undefined;
    m.status = 'interrompida';
    m.checkpointNote = 'Alterações rejeitadas pelo usuário durante a revisão manual.';
    m.updatedAt = new Date().toISOString();
    const dev = draft.agents.find((a) => a.id === 'desenvolvedor');
    if (dev && dev.currentMissionId === missionId) {
      dev.status = 'disponivel';
      dev.currentMissionId = null;
      dev.currentTaskSummary = null;
    }
  });

  nuraStorage.logActivity({
    projectId: mission.projectId,
    missionId,
    agentId: 'usuario',
    level: 'aviso',
    action: 'Alterações propostas foram rejeitadas',
    details: 'Nenhuma modificação foi gravada no projeto.',
  });
  refreshDocsForProject(mission.projectId);
  return nuraStorage.getState().missions.find((m) => m.id === missionId)!;
}
