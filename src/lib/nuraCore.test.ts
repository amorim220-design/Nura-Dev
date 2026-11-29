import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkBudgetAndLoopGuard,
  computeProjectProgress,
  CONTROL_DOC_PATHS,
  createInitialAgents,
  DEFAULT_SAFETY_SETTINGS,
  detectFileConflicts,
  generateControlDocuments,
  parseLocalBridgeHandshake,
  resolveAgentExecutionConfig,
  validateLocalBridgeUrl,
  validateProjectRelativePath,
} from './nuraCore';
import type { Mission, Project, SubTask } from '../types/nura';

test('createInitialAgents creates all 8 required agents with zero fake usage', () => {
  const agents = createInitialAgents();
  assert.equal(agents.length, 8);
  const ids = agents.map((a) => a.id);
  assert.deepEqual(ids, [
    'coordenador',
    'desenvolvedor',
    'designer',
    'depurador',
    'seguranca',
    'testador',
    'documentador',
    'compilador',
  ]);
  for (const agent of agents) {
    assert.equal(agent.tokensUsed, 0);
    assert.equal(agent.callsCount, 0);
  }
  const compilador = agents.find((a) => a.id === 'compilador');
  assert.equal(compilador?.status, 'nao_conectado');
});

test('resolveAgentExecutionConfig adapts model, thinking level, and manual approval by mode', () => {
  const eco = resolveAgentExecutionConfig('economico', 'desenvolvedor', 'gemini-4-hydrogen', DEFAULT_SAFETY_SETTINGS);
  assert.equal(eco.modelId, 'gemini-3.1-flash-lite');
  assert.equal(eco.thinkingLevel, 'LOW');

  const adv = resolveAgentExecutionConfig('avancado', 'coordenador', 'gemini-3.1-flash-lite', DEFAULT_SAFETY_SETTINGS);
  assert.equal(adv.modelId, 'gemini-4-hydrogen');
  assert.equal(adv.thinkingLevel, 'HIGH');

  const manual = resolveAgentExecutionConfig('manual', 'desenvolvedor', 'gemini-4-hydrogen', DEFAULT_SAFETY_SETTINGS);
  assert.equal(manual.requiresApproval, true);

  const auto = resolveAgentExecutionConfig('autonomo', 'desenvolvedor', 'gemini-4-hydrogen', {
    ...DEFAULT_SAFETY_SETTINGS,
    requireApprovalBeforeFileWrite: true,
  });
  assert.equal(auto.requiresApproval, false);
});

test('checkBudgetAndLoopGuard blocks budget overrun, max calls, and excessive review loops', () => {
  const ok = checkBudgetAndLoopGuard({
    totalTokensUsed: 1000,
    missionCallsMade: 2,
    reviewCycles: 1,
    settings: DEFAULT_SAFETY_SETTINGS,
  });
  assert.equal(ok.allowed, true);

  const overBudget = checkBudgetAndLoopGuard({
    totalTokensUsed: DEFAULT_SAFETY_SETTINGS.tokenBudgetLimit,
    missionCallsMade: 1,
    reviewCycles: 0,
    settings: DEFAULT_SAFETY_SETTINGS,
  });
  assert.equal(overBudget.allowed, false);
  assert.match(overBudget.reason ?? '', /orçamento/i);

  const overCalls = checkBudgetAndLoopGuard({
    totalTokensUsed: 500,
    missionCallsMade: DEFAULT_SAFETY_SETTINGS.maxCallsPerMission,
    reviewCycles: 0,
    settings: DEFAULT_SAFETY_SETTINGS,
  });
  assert.equal(overCalls.allowed, false);
  assert.match(overCalls.reason ?? '', /loops/i);

  const overReviews = checkBudgetAndLoopGuard({
    totalTokensUsed: 500,
    missionCallsMade: 3,
    reviewCycles: DEFAULT_SAFETY_SETTINGS.maxReviewCycles + 1,
    settings: DEFAULT_SAFETY_SETTINGS,
  });
  assert.equal(overReviews.allowed, false);
});

test('validateProjectRelativePath blocks path traversal, absolute paths, and .env tampering', () => {
  assert.equal(validateProjectRelativePath('src/components/App.tsx').valid, true);
  assert.equal(validateProjectRelativePath('../secrets.txt').valid, false);
  assert.equal(validateProjectRelativePath('src/../../etc/passwd').valid, false);
  assert.equal(validateProjectRelativePath('C:\\Windows\\system32\\cmd.exe').valid, false);
  assert.equal(validateProjectRelativePath('.env').valid, false);
  assert.equal(validateProjectRelativePath('src/file\0.ts').valid, false);
});

test('detectFileConflicts detects parallel sub-tasks targeting the same file in one parallelGroup', () => {
  const tasks: SubTask[] = [
    {
      id: 't1',
      title: 'Auth module',
      description: 'Add auth',
      assignedAgent: 'desenvolvedor',
      targetFiles: ['src/auth.ts', 'src/types.ts'],
      parallelGroup: 1,
      status: 'pendente',
    },
    {
      id: 't2',
      title: 'Billing module',
      description: 'Add billing',
      assignedAgent: 'desenvolvedor',
      targetFiles: ['src/billing.ts', 'src/types.ts'],
      parallelGroup: 1,
      status: 'pendente',
    },
    {
      id: 't3',
      title: 'Sequential update',
      description: 'Update types after group 1',
      assignedAgent: 'desenvolvedor',
      targetFiles: ['src/types.ts'],
      parallelGroup: 2,
      status: 'pendente',
    },
  ];
  const conflicts = detectFileConflicts(tasks);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].file, 'src/types.ts');
  assert.equal(conflicts[0].group, 1);
  assert.deepEqual(conflicts[0].taskIds, ['t1', 't2']);
});

test('generateControlDocuments creates all 6 required control files without fake test approvals', () => {
  const project: Project = {
    id: 'p1',
    name: 'Sistema Alpha',
    description: 'Projeto de teste',
    languages: ['TypeScript'],
    objectives: ['Criar API segura'],
    githubRepo: '',
    version: '0.1.0',
    archived: false,
    createdAt: '2026-11-28T00:00:00.000Z',
    updatedAt: '2026-11-28T00:00:00.000Z',
    files: [
      {
        path: 'src/index.ts',
        content: 'export const ok = true;',
        language: 'typescript',
        updatedAt: '2026-11-28T00:00:00.000Z',
        updatedBy: 'usuario',
      },
    ],
    memory: {
      contextSummary: 'Memória isolada Alpha',
      architectureNotes: ['Arquitetura modular'],
      decisions: [],
      pendingItems: ['Implementar endpoint principal'],
      lastCheckpoint: null,
      lastMissionId: null,
    },
    testRecords: [],
    technicalReports: [],
    tokensUsed: 0,
  };

  const docs = generateControlDocuments(project, [], createInitialAgents(), '2026-11-28T12:00:00.000Z');
  assert.deepEqual(
    docs.map((d) => d.path),
    [...CONTROL_DOC_PATHS]
  );
  const relatorio = docs.find((d) => d.path === 'RELATORIO_TESTES.md');
  assert.ok(relatorio?.content.includes('Nenhum teste automatizado foi executado'));
});

test('computeProjectProgress computes real mission progress accurately', () => {
  assert.equal(computeProjectProgress([]), 0);
  const missions: Mission[] = [
    {
      id: 'm1',
      projectId: 'p1',
      title: 'M1',
      objective: 'O1',
      status: 'concluida',
      currentStage: 'entrega',
      mode: 'equilibrado',
      createdAt: '2026-11-28T00:00:00.000Z',
      updatedAt: '2026-11-28T00:00:00.000Z',
      subTasks: [],
      auditFindings: [],
      reviewCycles: 0,
      tokensUsed: 120,
      callsMade: 2,
    },
    {
      id: 'm2',
      projectId: 'p1',
      title: 'M2',
      objective: 'O2',
      status: 'em_andamento',
      currentStage: 'implementacao',
      mode: 'equilibrado',
      createdAt: '2026-11-28T00:00:00.000Z',
      updatedAt: '2026-11-28T00:00:00.000Z',
      subTasks: [
        {
          id: 's1',
          title: 'S1',
          description: '',
          assignedAgent: 'desenvolvedor',
          targetFiles: [],
          parallelGroup: 1,
          status: 'concluida',
        },
        {
          id: 's2',
          title: 'S2',
          description: '',
          assignedAgent: 'seguranca',
          targetFiles: [],
          parallelGroup: 2,
          status: 'pendente',
        },
      ],
      auditFindings: [],
      reviewCycles: 0,
      tokensUsed: 80,
      callsMade: 1,
    },
  ];
  assert.equal(computeProjectProgress(missions), 75);
});

test('validateLocalBridgeUrl treats empty URL as optional and blocks metadata endpoints', () => {
  const empty = validateLocalBridgeUrl('');
  assert.equal(empty.configured, false);
  assert.equal(empty.valid, false);

  const metadata = validateLocalBridgeUrl('http://169.254.169.254/latest/meta-data');
  assert.equal(metadata.configured, true);
  assert.equal(metadata.valid, false);

  const badScheme = validateLocalBridgeUrl('file:///etc/passwd');
  assert.equal(badScheme.valid, false);

  const valid = validateLocalBridgeUrl('http://127.0.0.1:4848/custom');
  assert.equal(valid.configured, true);
  assert.equal(valid.valid, true);
  assert.equal(valid.healthUrl, 'http://127.0.0.1:4848/health');
});

test('parseLocalBridgeHandshake rejects non-bridge responses and parses genuine capabilities', () => {
  assert.equal(parseLocalBridgeHandshake(null).valid, false);
  assert.equal(parseLocalBridgeHandshake({ ok: true }).valid, false);
  assert.equal(parseLocalBridgeHandshake({ service: 'other', ok: true }).valid, false);

  const genuine = parseLocalBridgeHandshake({
    service: 'nura-local-bridge',
    ok: true,
    os: 'Linux x64',
    capabilities: {
      filesystem: true,
      git: true,
      codexCli: false,
      compilers: false,
      terminalShell: true,
    },
  });
  assert.equal(genuine.valid, true);
  assert.equal(genuine.os, 'Linux x64');
  assert.equal(genuine.capabilities.filesystem, true);
  assert.equal(genuine.capabilities.codexCli, false);
});

