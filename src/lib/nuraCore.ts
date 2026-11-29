import type {
  AgentConfig,
  AgentId,
  Mission,
  OperationMode,
  Project,
  ProjectFile,
  SafetySettings,
  SubTask,
} from '../types/nura';

export const NURA_VERSION = '0.1.0';

export const CONTROL_DOC_PATHS = [
  'AGENTS.md',
  'PROGRESSO.md',
  'MISSOES.md',
  'CHANGELOG.md',
  'RELATORIO_TESTES.md',
  'CONTEXTO_PROJETO.md',
] as const;

export const DEFAULT_SAFETY_SETTINGS: SafetySettings = {
  operationMode: 'equilibrado',
  tokenBudgetLimit: 250000,
  maxCallsPerMission: 12,
  maxReviewCycles: 2,
  requireApprovalBeforeFileWrite: false,
  requireApprovalBeforeDelete: true,
  autoSnapshotBeforeWrite: true,
  allowParallelExecution: true,
};

export function createInitialAgents(): AgentConfig[] {
  return [
    {
      id: 'coordenador',
      code: 'AG-01',
      name: 'Coordenador',
      roleTitle: 'Orquestração e Planejamento',
      description:
        'Interpreta solicitações, cria planos técnicos, divide o trabalho em missões e supervisiona os demais agentes.',
      v01Priority: 'ativo',
      accentColor: '#38BDF8',
      providerId: 'gemini',
      modelId: 'gemini-4-hydrogen',
      status: 'disponivel',
      currentMissionId: null,
      currentTaskSummary: null,
      tokensUsed: 0,
      callsCount: 0,
      lastActiveAt: null,
    },
    {
      id: 'desenvolvedor',
      code: 'AG-02',
      name: 'Desenvolvedor',
      roleTitle: 'Implementação e Correções',
      description:
        'Escreve códigos estruturados, implementa funcionalidades e aplica correções apontadas pela auditoria.',
      v01Priority: 'ativo',
      accentColor: '#22D3EE',
      providerId: 'gemini',
      modelId: 'gemini-4-hydrogen',
      status: 'disponivel',
      currentMissionId: null,
      currentTaskSummary: null,
      tokensUsed: 0,
      callsCount: 0,
      lastActiveAt: null,
    },
    {
      id: 'designer',
      code: 'AG-03',
      name: 'Designer',
      roleTitle: 'Interface e Experiência (UI/UX)',
      description:
        'Projeta interfaces, identidade visual, acessibilidade e fluxos de experiência do usuário.',
      v01Priority: 'suporte_chat',
      accentColor: '#818CF8',
      providerId: 'gemini',
      modelId: 'gemini-3.1-flash-lite',
      status: 'disponivel',
      currentMissionId: null,
      currentTaskSummary: null,
      tokensUsed: 0,
      callsCount: 0,
      lastActiveAt: null,
    },
    {
      id: 'depurador',
      code: 'AG-04',
      name: 'Depurador',
      roleTitle: 'Diagnóstico e Desempenho',
      description:
        'Analisa erros, logs, incompatibilidades de dependências e gargalos de desempenho.',
      v01Priority: 'suporte_chat',
      accentColor: '#F59E0B',
      providerId: 'gemini',
      modelId: 'gemini-4-hydrogen',
      status: 'disponivel',
      currentMissionId: null,
      currentTaskSummary: null,
      tokensUsed: 0,
      callsCount: 0,
      lastActiveAt: null,
    },
    {
      id: 'seguranca',
      code: 'AG-05',
      name: 'Auditor / Segurança',
      roleTitle: 'Revisão, Segurança e Validação',
      description:
        'Audita códigos gerados, identifica vulnerabilidades, riscos operacionais e valida entregas antes da conclusão.',
      v01Priority: 'ativo',
      accentColor: '#34D399',
      providerId: 'gemini',
      modelId: 'gemini-4-hydrogen',
      status: 'disponivel',
      currentMissionId: null,
      currentTaskSummary: null,
      tokensUsed: 0,
      callsCount: 0,
      lastActiveAt: null,
    },
    {
      id: 'testador',
      code: 'AG-06',
      name: 'Testador',
      roleTitle: 'Verificação e Regressões',
      description:
        'Especifica casos de teste, analisa regressões e registra resultados reais (execução automatizada requer ponte local).',
      v01Priority: 'suporte_chat',
      accentColor: '#A78BFA',
      providerId: 'gemini',
      modelId: 'gemini-3.1-flash-lite',
      status: 'disponivel',
      currentMissionId: null,
      currentTaskSummary: null,
      tokensUsed: 0,
      callsCount: 0,
      lastActiveAt: null,
    },
    {
      id: 'documentador',
      code: 'AG-07',
      name: 'Documentador',
      roleTitle: 'Memória e Controle Técnico',
      description:
        'Mantém atualizados AGENTS.md, PROGRESSO.md, MISSOES.md, CHANGELOG.md, RELATORIO_TESTES.md e CONTEXTO_PROJETO.md.',
      v01Priority: 'suporte_chat',
      accentColor: '#60A5FA',
      providerId: 'gemini',
      modelId: 'gemini-3.1-flash-lite',
      status: 'disponivel',
      currentMissionId: null,
      currentTaskSummary: null,
      tokensUsed: 0,
      callsCount: 0,
      lastActiveAt: null,
    },
    {
      id: 'compilador',
      code: 'AG-08',
      name: 'Compilador',
      roleTitle: 'Build e Empacotamento Local',
      description:
        'Gerencia compilação, empacotamento e geração de versões instaláveis quando conectado ao serviço local Windows/Linux.',
      v01Priority: 'ponte_local',
      accentColor: '#94A3B8',
      providerId: 'local',
      modelId: 'local-bridge-required',
      status: 'nao_conectado',
      currentMissionId: null,
      currentTaskSummary: null,
      tokensUsed: 0,
      callsCount: 0,
      lastActiveAt: null,
    },
  ];
}

export interface ResolvedExecutionConfig {
  modelId: string;
  thinkingLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  requiresApproval: boolean;
  maxReviewCycles: number;
}

export function resolveAgentExecutionConfig(
  mode: OperationMode,
  agentId: AgentId,
  agentOverrideModel: string | undefined,
  settings: SafetySettings
): ResolvedExecutionConfig {
  const safeModel =
    agentOverrideModel === 'gemini-3.1-flash-lite' || agentOverrideModel === 'gemini-4-hydrogen'
      ? agentOverrideModel
      : 'gemini-4-hydrogen';

  switch (mode) {
    case 'economico':
      return {
        modelId: 'gemini-3.1-flash-lite',
        thinkingLevel: 'LOW',
        requiresApproval: settings.requireApprovalBeforeFileWrite,
        maxReviewCycles: Math.min(1, settings.maxReviewCycles),
      };
    case 'equilibrado': {
      const heavyAgents: AgentId[] = ['desenvolvedor', 'seguranca', 'depurador'];
      return {
        modelId: heavyAgents.includes(agentId) ? safeModel : 'gemini-3.1-flash-lite',
        thinkingLevel: heavyAgents.includes(agentId) ? 'MEDIUM' : 'LOW',
        requiresApproval: settings.requireApprovalBeforeFileWrite,
        maxReviewCycles: settings.maxReviewCycles,
      };
    }
    case 'avancado':
      return {
        modelId: 'gemini-4-hydrogen',
        thinkingLevel: 'HIGH',
        requiresApproval: settings.requireApprovalBeforeFileWrite,
        maxReviewCycles: settings.maxReviewCycles,
      };
    case 'autonomo':
      return {
        modelId: safeModel,
        thinkingLevel: 'MEDIUM',
        requiresApproval: false,
        maxReviewCycles: settings.maxReviewCycles,
      };
    case 'manual':
      return {
        modelId: safeModel,
        thinkingLevel: 'MEDIUM',
        requiresApproval: true,
        maxReviewCycles: settings.maxReviewCycles,
      };
  }
}

export interface GuardCheckResult {
  allowed: boolean;
  reason?: string;
}

export function checkBudgetAndLoopGuard(params: {
  totalTokensUsed: number;
  missionCallsMade: number;
  reviewCycles: number;
  settings: SafetySettings;
}): GuardCheckResult {
  if (params.totalTokensUsed >= params.settings.tokenBudgetLimit) {
    return {
      allowed: false,
      reason: `Limite de orçamento de tokens atingido (${params.totalTokensUsed.toLocaleString('pt-BR')} / ${params.settings.tokenBudgetLimit.toLocaleString('pt-BR')}). Aumente o limite em Configurações para continuar.`,
    };
  }
  if (params.missionCallsMade >= params.settings.maxCallsPerMission) {
    return {
      allowed: false,
      reason: `Limite de chamadas por missão atingido (${params.missionCallsMade}/${params.settings.maxCallsPerMission}). Proteção contra loops acionada.`,
    };
  }
  if (params.reviewCycles > params.settings.maxReviewCycles) {
    return {
      allowed: false,
      reason: `Máximo de ciclos de revisão entre Auditor e Desenvolvedor atingido (${params.settings.maxReviewCycles}). Intervenção humana recomendada.`,
    };
  }
  return { allowed: true };
}

export function validateProjectRelativePath(rawPath: string): { valid: boolean; normalized: string; error?: string } {
  if (!rawPath || typeof rawPath !== 'string') {
    return { valid: false, normalized: '', error: 'Caminho de arquivo vazio.' };
  }
  if (rawPath.includes('\0')) {
    return { valid: false, normalized: '', error: 'Caminho contém caractere inválido.' };
  }
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (!normalized) {
    return { valid: false, normalized: '', error: 'Caminho de arquivo inválido.' };
  }
  if (/^[a-zA-Z]:/.test(normalized) || normalized.startsWith('~')) {
    return { valid: false, normalized: '', error: 'Acesso a caminhos absolutos ou externos ao projeto é bloqueado.' };
  }
  const segments = normalized.split('/');
  if (segments.some((seg) => seg === '..' || seg === '.' || seg.trim() === '')) {
    return {
      valid: false,
      normalized: '',
      error: 'Acesso fora da raiz do projeto (".." ou segmentos vazios) não é permitido.',
    };
  }
  const forbiddenNames = ['.env', '.env.local', '.git/config'];
  if (forbiddenNames.includes(normalized.toLowerCase())) {
    return {
      valid: false,
      normalized: '',
      error: 'Alteração direta de arquivos sensíveis de ambiente é restrita por segurança.',
    };
  }
  return { valid: true, normalized };
}

export function detectFileConflicts(tasks: SubTask[]): Array<{ group: number; file: string; taskIds: string[] }> {
  const byGroup = new Map<number, Map<string, string[]>>();
  for (const task of tasks) {
    if (!byGroup.has(task.parallelGroup)) {
      byGroup.set(task.parallelGroup, new Map());
    }
    const fileMap = byGroup.get(task.parallelGroup)!;
    for (const file of task.targetFiles) {
      const normalized = file.replace(/\\/g, '/').replace(/^\/+/, '').trim();
      const existing = fileMap.get(normalized) ?? [];
      existing.push(task.id);
      fileMap.set(normalized, existing);
    }
  }

  const conflicts: Array<{ group: number; file: string; taskIds: string[] }> = [];
  for (const [group, fileMap] of byGroup.entries()) {
    for (const [file, taskIds] of fileMap.entries()) {
      if (taskIds.length > 1) {
        conflicts.push({ group, file, taskIds });
      }
    }
  }
  return conflicts;
}

export function inferLanguageFromPath(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase() ?? '';
  const map: Record<string, string> = {
    ts: 'typescript',
    tsx: 'typescript',
    js: 'javascript',
    jsx: 'javascript',
    json: 'json',
    html: 'html',
    css: 'css',
    md: 'markdown',
    py: 'python',
    sql: 'sql',
    sh: 'shell',
    yml: 'yaml',
    yaml: 'yaml',
  };
  return map[ext] ?? 'plaintext';
}

export function computeProjectProgress(missions: Mission[]): number {
  if (missions.length === 0) return 0;
  let score = 0;
  for (const mission of missions) {
    if (mission.status === 'concluida') {
      score += 1;
    } else if (mission.subTasks.length > 0) {
      const done = mission.subTasks.filter((t) => t.status === 'concluida').length;
      score += done / mission.subTasks.length;
    } else if (mission.status === 'em_andamento' || mission.status === 'aguardando_aprovacao') {
      score += 0.25;
    }
  }
  return Math.round((score / missions.length) * 100);
}

export function generateControlDocuments(
  project: Project,
  projectMissions: Mission[],
  agents: AgentConfig[],
  timestampIso: string
): ProjectFile[] {
  const completedMissions = projectMissions.filter((m) => m.status === 'concluida');
  const activeMissions = projectMissions.filter(
    (m) => m.status === 'em_andamento' || m.status === 'aguardando_aprovacao' || m.status === 'pausada'
  );
  const progressPct = computeProjectProgress(projectMissions);

  const agentsMd = [
    `# AGENTS.md — ${project.name}`,
    '',
    `> Gerado automaticamente pela central **NURA DEV** em ${timestampIso}.`,
    '',
    '## Equipe de Agentes Configurada',
    '',
    '| Código | Agente | Responsabilidade | Provedor / Modelo | Status V0.1 |',
    '| :--- | :--- | :--- | :--- | :--- |',
    ...agents.map(
      (a) =>
        `| ${a.code} | **${a.name}** | ${a.roleTitle} | \`${a.providerId}/${a.modelId}\` | ${a.v01Priority === 'ativo' ? 'Ativo no fluxo principal' : a.v01Priority === 'suporte_chat' ? 'Disponível via chat/suporte' : 'Requer ponte local'} |`
    ),
    '',
    '## Regras Operacionais e Segurança',
    '- Nunca executar comandos destrutivos automaticamente.',
    '- Nunca declarar testes aprovados sem execução real.',
    '- Nunca simular compilações ou integrações externas desconectadas.',
    '- Manter snapshots antes de alterações em código.',
    '- Isolar memória e arquivos estritamente ao projeto atual.',
  ].join('\n');

  const progressoMd = [
    `# PROGRESSO.md — ${project.name}`,
    '',
    `- **Versão Atual:** ${project.version}`,
    `- **Progresso Geral das Missões:** ${progressPct}%`,
    `- **Missões Registradas:** ${projectMissions.length}`,
    `- **Missões Concluídas:** ${completedMissions.length}`,
    `- **Missões Ativas / Pausadas:** ${activeMissions.length}`,
    `- **Tokens Consumidos no Projeto:** ${project.tokensUsed.toLocaleString('pt-BR')}`,
    `- **Última Atualização:** ${timestampIso}`,
    '',
    '## Último Checkpoint de Continuidade',
    project.memory.lastCheckpoint
      ? project.memory.lastCheckpoint
      : 'Nenhum checkpoint operacional registrado até o momento. Inicie uma missão para gerar histórico real.',
    '',
    '## Pendências Atuais',
    ...(project.memory.pendingItems.length > 0
      ? project.memory.pendingItems.map((item) => `- [ ] ${item}`)
      : ['- Nenhuma pendência registrada.']),
  ].join('\n');

  const missoesMd = [
    `# MISSOES.md — ${project.name}`,
    '',
    projectMissions.length === 0
      ? 'Nenhuma missão foi executada neste projeto até o momento.'
      : projectMissions
          .map((m) => {
            const tasksBlock =
              m.subTasks.length > 0
                ? m.subTasks
                    .map(
                      (t) =>
                        `  - [${t.status === 'concluida' ? 'x' : ' '}] **${t.title}** (${t.assignedAgent}) — ${t.status}`
                    )
                    .join('\n')
                : '  - Sem subtarefas registradas.';
            return [
              `## ${m.title}`,
              `- **ID:** \`${m.id}\``,
              `- **Status:** ${m.status} | **Etapa:** ${m.currentStage} | **Modo:** ${m.mode}`,
              `- **Objetivo:** ${m.objective}`,
              `- **Auditoria:** ${m.auditVerdict ?? 'pendente'} (${m.auditFindings.length} achados)`,
              `- **Tokens Reais:** ${m.tokensUsed.toLocaleString('pt-BR')}`,
              '- **Subtarefas:**',
              tasksBlock,
              m.nextRecommendedMission ? `- **Próxima Missão Sugerida:** ${m.nextRecommendedMission}` : '',
            ]
              .filter(Boolean)
              .join('\n');
          })
          .join('\n\n'),
  ].join('\n');

  const changelogMd = [
    `# CHANGELOG.md — ${project.name}`,
    '',
    `## [${project.version}] - ${timestampIso.slice(0, 10)}`,
    '',
    '### Decisões Técnicas e Entregas Registradas',
    ...(project.memory.decisions.length > 0
      ? project.memory.decisions.map(
          (d) => `- **${d.title}** (${d.author}, ${d.createdAt.slice(0, 16).replace('T', ' ')}): ${d.rationale}`
        )
      : ['- Projeto inicializado na central NURA DEV sem alterações de agentes aplicadas ainda.']),
    '',
    '### Missões Concluídas',
    ...(completedMissions.length > 0
      ? completedMissions.map((m) => `- ${m.title}: ${m.planSummary ?? m.objective}`)
      : ['- Nenhuma missão concluída até o momento.']),
  ].join('\n');

  const relatorioTestesMd = [
    `# RELATORIO_TESTES.md — ${project.name}`,
    '',
    '> Política NURA DEV: Nenhum teste é marcado como aprovado sem execução real verificável.',
    '',
    '## Registros de Testes',
    ...(project.testRecords.length > 0
      ? project.testRecords.map(
          (r) =>
            `- **${r.name}** — Status: \`${r.status}\` (${r.executedAt})\n  - Detalhes: ${r.details}`
        )
      : [
          '- **Status atual:** Nenhum teste automatizado foi executado para este projeto ainda.',
          '- **Ambiente de Execução Local:** Desconectado (execução de suítes locais de projeto requer ponte Windows/Linux conectada).',
        ]),
  ].join('\n');

  const contextoMd = [
    `# CONTEXTO_PROJETO.md — ${project.name}`,
    '',
    '## Visão Geral',
    project.description || 'Sem descrição definida.',
    '',
    `- **Linguagens:** ${project.languages.join(', ') || 'Não definidas'}`,
    `- **Repositório GitHub:** ${project.githubRepo || 'Não vinculado'}`,
    `- **Versão:** ${project.version}`,
    '',
    '## Objetivos do Projeto',
    ...(project.objectives.length > 0
      ? project.objectives.map((obj) => `- ${obj}`)
      : ['- Nenhum objetivo cadastrado.']),
    '',
    '## Memória Independente (Recuperação de Contexto)',
    project.memory.contextSummary || 'Contexto inicial do projeto carregado sem histórico prévio de missões.',
    '',
    '## Notas de Arquitetura',
    ...(project.memory.architectureNotes.length > 0
      ? project.memory.architectureNotes.map((n) => `- ${n}`)
      : ['- Nenhuma nota arquitetural registrada.']),
    '',
    '## Inventário de Arquivos do Projeto',
    ...project.files
      .filter((f) => !f.isControlDoc)
      .map((f) => `- \`${f.path}\` (${f.language})`),
  ].join('\n');

  const docs: Array<{ path: (typeof CONTROL_DOC_PATHS)[number]; content: string }> = [
    { path: 'AGENTS.md', content: agentsMd },
    { path: 'PROGRESSO.md', content: progressoMd },
    { path: 'MISSOES.md', content: missoesMd },
    { path: 'CHANGELOG.md', content: changelogMd },
    { path: 'RELATORIO_TESTES.md', content: relatorioTestesMd },
    { path: 'CONTEXTO_PROJETO.md', content: contextoMd },
  ];

  return docs.map((doc) => ({
    path: doc.path,
    content: doc.content,
    language: 'markdown',
    updatedAt: timestampIso,
    updatedBy: 'documentador',
    isControlDoc: true,
  }));
}

export function syncProjectControlDocs(
  project: Project,
  projectMissions: Mission[],
  agents: AgentConfig[],
  timestampIso = new Date().toISOString()
): Project {
  const nonControlFiles = project.files.filter(
    (f) => !CONTROL_DOC_PATHS.includes(f.path as (typeof CONTROL_DOC_PATHS)[number])
  );
  const controlDocs = generateControlDocuments(project, projectMissions, agents, timestampIso);
  return {
    ...project,
    files: [...nonControlFiles, ...controlDocs],
    updatedAt: timestampIso,
  };
}

export function validateLocalBridgeUrl(rawUrl: string | undefined | null): {
  configured: boolean;
  valid: boolean;
  healthUrl?: string;
  error?: string;
} {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) {
    return {
      configured: false,
      valid: false,
      error: 'Serviço opcional NURA Local Bridge não configurado no servidor (NURA_LOCAL_BRIDGE_URL vazio).',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      configured: true,
      valid: false,
      error: 'Endereço configurado em NURA_LOCAL_BRIDGE_URL é inválido.',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      configured: true,
      valid: false,
      error: 'Apenas protocolos http:// ou https:// são permitidos para o NURA Local Bridge.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === '169.254.169.254' ||
    host === 'metadata.google.internal' ||
    host.startsWith('169.254.') ||
    host === '0.0.0.0'
  ) {
    return {
      configured: true,
      valid: false,
      error: 'Endereço bloqueado por política de segurança de rede.',
    };
  }

  return {
    configured: true,
    valid: true,
    healthUrl: `${parsed.origin}/health`,
  };
}

export function parseLocalBridgeHandshake(payload: unknown): {
  valid: boolean;
  os: string | null;
  capabilities: {
    filesystem: boolean;
    git: boolean;
    codexCli: boolean;
    compilers: boolean;
    terminalShell: boolean;
  };
} {
  const emptyCaps = {
    filesystem: false,
    git: false,
    codexCli: false,
    compilers: false,
    terminalShell: false,
  };

  if (!payload || typeof payload !== 'object') {
    return { valid: false, os: null, capabilities: emptyCaps };
  }

  const obj = payload as Record<string, unknown>;
  if (obj.service !== 'nura-local-bridge' || obj.ok !== true) {
    return { valid: false, os: null, capabilities: emptyCaps };
  }

  const rawCaps = (obj.capabilities && typeof obj.capabilities === 'object'
    ? obj.capabilities
    : {}) as Record<string, unknown>;

  return {
    valid: true,
    os: typeof obj.os === 'string' && obj.os.trim() ? obj.os.trim() : null,
    capabilities: {
      filesystem: rawCaps.filesystem === true,
      git: rawCaps.git === true,
      codexCli: rawCaps.codexCli === true,
      compilers: rawCaps.compilers === true,
      terminalShell: rawCaps.terminalShell === true,
    },
  };
}

