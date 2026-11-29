import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import type {
  AgentId,
  AIProviderId,
  Project,
  SafetySettings,
} from './src/types/nura';
import {
  inferLanguageFromPath,
  NURA_VERSION,
  syncProjectControlDocs,
  validateProjectRelativePath,
} from './src/lib/nuraCore';
import { geminiProvider } from './server/providers/geminiProvider';
import {
  getLocalBridgeStatus,
  getProvidersCatalog,
  testLocalBridgeConnection,
} from './server/providers/registry';
import { nuraStorage } from './server/storage';
import {
  pauseAllOperations,
  rejectPendingApproval,
  resumeGlobalOperations,
  runOrResumeMission,
  sendAgentChatMessage,
} from './server/orchestrator/engine';

async function startServer(): Promise<void> {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '6mb' }));

  // System status & providers (non-blocking even if Local Bridge is absent)
  app.get('/api/system/status', (_req, res) => {
    res.json({
      geminiConfigured: geminiProvider.isConfigured(),
      providers: getProvidersCatalog(),
      localBridge: getLocalBridgeStatus(),
      serverTime: new Date().toISOString(),
      version: NURA_VERSION,
    });
  });

  // Real optional NURA Local Bridge connection test (never simulates connection)
  app.post('/api/local-bridge/test', async (_req, res) => {
    const localBridge = await testLocalBridgeConnection();
    nuraStorage.logActivity({
      projectId: nuraStorage.getState().activeProjectId,
      agentId: 'sistema',
      level: localBridge.connected ? 'sucesso' : 'info',
      action: `Teste do NURA Local Bridge: ${localBridge.statusLabel}`,
      details: localBridge.message,
    });
    res.json({
      localBridge,
      systemStatus: {
        geminiConfigured: geminiProvider.isConfigured(),
        providers: getProvidersCatalog(),
        localBridge,
        serverTime: new Date().toISOString(),
        version: NURA_VERSION,
      },
      state: nuraStorage.getState(),
    });
  });

  // Full persisted state
  app.get('/api/state', (_req, res) => {
    res.json(nuraStorage.getState());
  });

  // Switch active project
  app.post('/api/projects/select', (req, res) => {
    const projectId = typeof req.body?.projectId === 'string' ? req.body.projectId : '';
    const state = nuraStorage.getState();
    if (!state.projects.some((p) => p.id === projectId)) {
      res.status(404).json({ error: 'Projeto não encontrado.' });
      return;
    }
    const next = nuraStorage.mutate((draft) => {
      draft.activeProjectId = projectId;
    });
    res.json(next);
  });

  // Create or import project
  app.post('/api/projects', (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name) {
      res.status(400).json({ error: 'Informe um nome válido para o projeto.' });
      return;
    }
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const languages = Array.isArray(req.body?.languages)
      ? req.body.languages.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
      : ['TypeScript'];
    const objectives = Array.isArray(req.body?.objectives)
      ? req.body.objectives.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
      : [];
    const githubRepo = typeof req.body?.githubRepo === 'string' ? req.body.githubRepo.trim() : '';
    const version = typeof req.body?.version === 'string' && req.body.version.trim() ? req.body.version.trim() : '0.1.0';

    const nowIso = new Date().toISOString();
    const incomingFiles = Array.isArray(req.body?.files) ? req.body.files : [];
    const validatedFiles: Project['files'] = [];

    for (const item of incomingFiles) {
      if (item && typeof item.path === 'string' && typeof item.content === 'string') {
        const check = validateProjectRelativePath(item.path);
        if (check.valid) {
          validatedFiles.push({
            path: check.normalized,
            content: item.content,
            language: inferLanguageFromPath(check.normalized),
            updatedAt: nowIso,
            updatedBy: 'usuario',
          });
        }
      }
    }

    if (validatedFiles.length === 0) {
      validatedFiles.push({
        path: 'README.md',
        content: `# ${name}\n\n${description || 'Projeto gerenciado pela central NURA DEV.'}\n`,
        language: 'markdown',
        updatedAt: nowIso,
        updatedBy: 'usuario',
      });
      validatedFiles.push({
        path: 'src/main.ts',
        content: `// Ponto de entrada inicial — ${name}\nexport const projectName = ${JSON.stringify(name)};\n`,
        language: 'typescript',
        updatedAt: nowIso,
        updatedBy: 'usuario',
      });
    }

    const baseProject: Project = {
      id: `proj-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      name,
      description,
      languages: languages.length > 0 ? languages : ['TypeScript'],
      objectives,
      githubRepo,
      version,
      archived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      files: validatedFiles,
      memory: {
        contextSummary: description || `Projeto ${name} criado na central NURA DEV.`,
        architectureNotes: [],
        decisions: [],
        pendingItems: objectives.length > 0 ? [...objectives] : ['Definir primeira missão técnica'],
        lastCheckpoint: null,
        lastMissionId: null,
      },
      testRecords: [],
      technicalReports: [],
      tokensUsed: 0,
    };

    const synced = syncProjectControlDocs(baseProject, [], nuraStorage.getState().agents, nowIso);

    nuraStorage.mutate((draft) => {
      draft.projects.unshift(synced);
      draft.activeProjectId = synced.id;
    });

    nuraStorage.createSnapshot(synced.id, 'Snapshot inicial do projeto', 'usuario');
    nuraStorage.logActivity({
      projectId: synced.id,
      agentId: 'usuario',
      level: 'sucesso',
      action: `Projeto criado: ${synced.name}`,
      details: `${validatedFiles.length} arquivo(s) inicial(is) e 6 documentos de controle gerados.`,
    });

    res.status(201).json({ project: synced, state: nuraStorage.getState() });
  });

  // Update project metadata / archive
  app.patch('/api/projects/:id', (req, res) => {
    const projectId = req.params.id;
    const state = nuraStorage.getState();
    const existing = state.projects.find((p) => p.id === projectId);
    if (!existing) {
      res.status(404).json({ error: 'Projeto não encontrado.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const next = nuraStorage.mutate((draft) => {
      const idx = draft.projects.findIndex((p) => p.id === projectId);
      const proj = draft.projects[idx];
      if (typeof req.body?.name === 'string' && req.body.name.trim()) proj.name = req.body.name.trim();
      if (typeof req.body?.description === 'string') proj.description = req.body.description.trim();
      if (Array.isArray(req.body?.languages)) {
        proj.languages = req.body.languages.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0);
      }
      if (Array.isArray(req.body?.objectives)) {
        proj.objectives = req.body.objectives.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0);
      }
      if (typeof req.body?.githubRepo === 'string') proj.githubRepo = req.body.githubRepo.trim();
      if (typeof req.body?.version === 'string' && req.body.version.trim()) proj.version = req.body.version.trim();
      if (typeof req.body?.archived === 'boolean') proj.archived = req.body.archived;

      const projectMissions = draft.missions.filter((m) => m.projectId === projectId);
      draft.projects[idx] = syncProjectControlDocs(proj, projectMissions, draft.agents, nowIso);
    });

    res.json(next);
  });

  // Save or create project file (with path confinement + auto snapshot)
  app.put('/api/projects/:id/files', (req, res) => {
    const projectId = req.params.id;
    const rawPath = typeof req.body?.path === 'string' ? req.body.path : '';
    const content = typeof req.body?.content === 'string' ? req.body.content : null;

    if (content === null) {
      res.status(400).json({ error: 'Conteúdo do arquivo inválido.' });
      return;
    }

    const check = validateProjectRelativePath(rawPath);
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }

    const state = nuraStorage.getState();
    const project = state.projects.find((p) => p.id === projectId);
    if (!project) {
      res.status(404).json({ error: 'Projeto não encontrado.' });
      return;
    }

    if (state.settings.autoSnapshotBeforeWrite) {
      nuraStorage.createSnapshot(projectId, `Edição manual: ${check.normalized}`, 'usuario');
    }

    const nowIso = new Date().toISOString();
    const next = nuraStorage.mutate((draft) => {
      const idx = draft.projects.findIndex((p) => p.id === projectId);
      const proj = draft.projects[idx];
      const fileIdx = proj.files.findIndex((f) => f.path === check.normalized);
      const fileEntry = {
        path: check.normalized,
        content,
        language: inferLanguageFromPath(check.normalized),
        updatedAt: nowIso,
        updatedBy: 'usuario',
        isControlDoc: false,
      };
      if (fileIdx >= 0) {
        proj.files[fileIdx] = fileEntry;
      } else {
        proj.files.push(fileEntry);
      }
      const projectMissions = draft.missions.filter((m) => m.projectId === projectId);
      draft.projects[idx] = syncProjectControlDocs(proj, projectMissions, draft.agents, nowIso);
    });

    nuraStorage.logActivity({
      projectId,
      agentId: 'usuario',
      level: 'info',
      action: `Arquivo salvo: ${check.normalized}`,
      details: 'Snapshot de segurança registrado antes da gravação.',
    });

    res.json(next);
  });

  // Delete project file (requires explicit confirmed=true)
  app.delete('/api/projects/:id/files', (req, res) => {
    const projectId = req.params.id;
    const rawPath = typeof req.body?.path === 'string' ? req.body.path : '';
    const confirmed = req.body?.confirmed === true;

    if (!confirmed) {
      res.status(400).json({ error: 'Confirmação explícita obrigatória para excluir arquivos.' });
      return;
    }
    const check = validateProjectRelativePath(rawPath);
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }

    nuraStorage.createSnapshot(projectId, `Backup antes de excluir ${check.normalized}`, 'usuario');

    const nowIso = new Date().toISOString();
    const next = nuraStorage.mutate((draft) => {
      const idx = draft.projects.findIndex((p) => p.id === projectId);
      if (idx === -1) return;
      const proj = draft.projects[idx];
      proj.files = proj.files.filter((f) => f.path !== check.normalized || f.isControlDoc);
      const projectMissions = draft.missions.filter((m) => m.projectId === projectId);
      draft.projects[idx] = syncProjectControlDocs(proj, projectMissions, draft.agents, nowIso);
    });

    nuraStorage.logActivity({
      projectId,
      agentId: 'usuario',
      level: 'aviso',
      action: `Arquivo excluído: ${check.normalized}`,
      details: 'Backup automático preservado nos snapshots do projeto.',
    });

    res.json(next);
  });

  // Create manual snapshot
  app.post('/api/projects/:id/snapshots', (req, res) => {
    const projectId = req.params.id;
    const label = typeof req.body?.label === 'string' && req.body.label.trim() ? req.body.label.trim() : 'Snapshot manual';
    const snap = nuraStorage.createSnapshot(projectId, label, 'usuario');
    if (!snap) {
      res.status(404).json({ error: 'Projeto não encontrado.' });
      return;
    }
    nuraStorage.logActivity({
      projectId,
      agentId: 'usuario',
      level: 'info',
      action: `Snapshot criado: ${label}`,
      details: `${Object.keys(snap.files).length} arquivo(s) preservados.`,
    });
    res.status(201).json({ snapshot: snap, state: nuraStorage.getState() });
  });

  // Rollback project to snapshot
  app.post('/api/projects/:id/snapshots/:snapshotId/restore', (req, res) => {
    const { id: projectId, snapshotId } = req.params;
    const state = nuraStorage.getState();
    const snapshot = state.snapshots.find((s) => s.id === snapshotId && s.projectId === projectId);
    if (!snapshot) {
      res.status(404).json({ error: 'Snapshot não encontrado para este projeto.' });
      return;
    }

    nuraStorage.createSnapshot(projectId, `Backup automático antes da reversão (${snapshot.label})`, 'sistema');

    const nowIso = new Date().toISOString();
    const next = nuraStorage.mutate((draft) => {
      const idx = draft.projects.findIndex((p) => p.id === projectId);
      if (idx === -1) return;
      const proj = draft.projects[idx];
      proj.files = Object.entries(snapshot.files).map(([filePath, fileContent]) => ({
        path: filePath,
        content: fileContent,
        language: inferLanguageFromPath(filePath),
        updatedAt: nowIso,
        updatedBy: 'sistema',
        isControlDoc: false,
      }));
      const projectMissions = draft.missions.filter((m) => m.projectId === projectId);
      draft.projects[idx] = syncProjectControlDocs(proj, projectMissions, draft.agents, nowIso);
    });

    nuraStorage.logActivity({
      projectId,
      agentId: 'usuario',
      level: 'aviso',
      action: `Projeto revertido para snapshot: ${snapshot.label}`,
      details: 'Estado anterior preservado automaticamente em novo snapshot.',
    });

    res.json(next);
  });

  // Agent controls (start / pause / stop / model / provider)
  app.patch('/api/agents/:agentId', (req, res) => {
    const agentId = req.params.agentId as AgentId;
    const state = nuraStorage.getState();
    const agent = state.agents.find((a) => a.id === agentId);
    if (!agent) {
      res.status(404).json({ error: 'Agente não encontrado.' });
      return;
    }

    const action = req.body?.action as 'iniciar' | 'pausar' | 'interromper' | undefined;
    const modelId = typeof req.body?.modelId === 'string' ? req.body.modelId : undefined;
    const providerId = typeof req.body?.providerId === 'string' ? (req.body.providerId as AIProviderId) : undefined;

    const next = nuraStorage.mutate((draft) => {
      const target = draft.agents.find((a) => a.id === agentId)!;
      if (providerId) {
        target.providerId = providerId;
      }
      if (modelId) {
        target.modelId = modelId;
      }
      if (action === 'iniciar') {
        target.status = target.providerId === 'gemini' ? 'disponivel' : 'nao_conectado';
        target.currentTaskSummary = null;
      } else if (action === 'pausar') {
        target.status = 'pausado';
        target.currentTaskSummary = 'Pausado pelo usuário';
      } else if (action === 'interromper') {
        target.status = target.providerId === 'gemini' ? 'disponivel' : 'nao_conectado';
        target.currentMissionId = null;
        target.currentTaskSummary = 'Operação interrompida';
      }
    });

    if (action) {
      nuraStorage.logActivity({
        projectId: next.activeProjectId,
        agentId,
        level: action === 'interromper' ? 'aviso' : 'info',
        action: `Agente ${agent.name}: comando "${action}"`,
        details: `Estado atual atualizado pelo painel de controle.`,
      });
    }

    res.json(next);
  });

  // Real individual agent chat via Gemini
  app.post('/api/agents/:agentId/chat', async (req, res) => {
    const agentId = req.params.agentId as AgentId;
    const projectId = typeof req.body?.projectId === 'string' ? req.body.projectId : nuraStorage.getState().activeProjectId;
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';

    if (!message) {
      res.status(400).json({ error: 'Digite uma mensagem para enviar ao agente.' });
      return;
    }

    try {
      const result = await sendAgentChatMessage({ projectId, agentId, message });
      res.json({ ...result, state: nuraStorage.getState() });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Falha ao enviar mensagem ao agente.',
        state: nuraStorage.getState(),
      });
    }
  });

  // Start a new multi-agent mission
  app.post('/api/missions', async (req, res) => {
    const projectId = typeof req.body?.projectId === 'string' ? req.body.projectId : nuraStorage.getState().activeProjectId;
    const title = typeof req.body?.title === 'string' ? req.body.title : undefined;
    const objective = typeof req.body?.objective === 'string' ? req.body.objective : '';

    if (!objective.trim()) {
      res.status(400).json({ error: 'Informe o objetivo da missão.' });
      return;
    }

    try {
      const mission = await runOrResumeMission({ projectId, title, objective });
      res.status(201).json({ mission, state: nuraStorage.getState() });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Erro ao executar missão.',
        state: nuraStorage.getState(),
      });
    }
  });

  // Resume interrupted / paused mission ("Continuar de Onde Parou")
  app.post('/api/missions/:missionId/resume', async (req, res) => {
    const { missionId } = req.params;
    const existing = nuraStorage.getState().missions.find((m) => m.id === missionId);
    if (!existing) {
      res.status(404).json({ error: 'Missão não encontrada.' });
      return;
    }
    try {
      const mission = await runOrResumeMission({ projectId: existing.projectId, missionId });
      res.json({ mission, state: nuraStorage.getState() });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Erro ao retomar missão.',
        state: nuraStorage.getState(),
      });
    }
  });

  // Approve pending manual changes for a mission
  app.post('/api/missions/:missionId/approve', async (req, res) => {
    const { missionId } = req.params;
    const existing = nuraStorage.getState().missions.find((m) => m.id === missionId);
    if (!existing || !existing.pendingApproval) {
      res.status(404).json({ error: 'Nenhuma aprovação pendente encontrada para esta missão.' });
      return;
    }
    try {
      const mission = await runOrResumeMission({
        projectId: existing.projectId,
        missionId,
        approvedChanges: true,
      });
      res.json({ mission, state: nuraStorage.getState() });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Erro ao aprovar e continuar missão.',
        state: nuraStorage.getState(),
      });
    }
  });

  // Reject pending manual changes
  app.post('/api/missions/:missionId/reject', (req, res) => {
    try {
      const mission = rejectPendingApproval(req.params.missionId);
      res.json({ mission, state: nuraStorage.getState() });
    } catch (error) {
      res.status(404).json({ error: error instanceof Error ? error.message : 'Missão não encontrada.' });
    }
  });

  // Global operations pause / resume
  app.post('/api/operations/pause-all', (_req, res) => {
    pauseAllOperations();
    res.json(nuraStorage.getState());
  });

  app.post('/api/operations/resume-all', (_req, res) => {
    resumeGlobalOperations();
    res.json(nuraStorage.getState());
  });

  // Update safety & operation mode settings
  app.patch('/api/settings', (req, res) => {
    const incoming = req.body as Partial<SafetySettings>;
    const validModes = ['economico', 'equilibrado', 'avancado', 'autonomo', 'manual'];

    const next = nuraStorage.mutate((draft) => {
      if (incoming.operationMode && validModes.includes(incoming.operationMode)) {
        draft.settings.operationMode = incoming.operationMode;
      }
      if (typeof incoming.tokenBudgetLimit === 'number' && incoming.tokenBudgetLimit >= 1000) {
        draft.settings.tokenBudgetLimit = Math.round(incoming.tokenBudgetLimit);
      }
      if (typeof incoming.maxCallsPerMission === 'number' && incoming.maxCallsPerMission >= 2 && incoming.maxCallsPerMission <= 40) {
        draft.settings.maxCallsPerMission = Math.round(incoming.maxCallsPerMission);
      }
      if (typeof incoming.maxReviewCycles === 'number' && incoming.maxReviewCycles >= 0 && incoming.maxReviewCycles <= 5) {
        draft.settings.maxReviewCycles = Math.round(incoming.maxReviewCycles);
      }
      if (typeof incoming.requireApprovalBeforeFileWrite === 'boolean') {
        draft.settings.requireApprovalBeforeFileWrite = incoming.requireApprovalBeforeFileWrite;
      }
      if (typeof incoming.requireApprovalBeforeDelete === 'boolean') {
        draft.settings.requireApprovalBeforeDelete = incoming.requireApprovalBeforeDelete;
      }
      if (typeof incoming.autoSnapshotBeforeWrite === 'boolean') {
        draft.settings.autoSnapshotBeforeWrite = incoming.autoSnapshotBeforeWrite;
      }
      if (typeof incoming.allowParallelExecution === 'boolean') {
        draft.settings.allowParallelExecution = incoming.allowParallelExecution;
      }
    });

    nuraStorage.logActivity({
      projectId: next.activeProjectId,
      agentId: 'usuario',
      level: 'info',
      action: `Configurações atualizadas (Modo: ${next.settings.operationMode})`,
      details: `Orçamento: ${next.settings.tokenBudgetLimit.toLocaleString('pt-BR')} tokens · Máx. chamadas/missão: ${next.settings.maxCallsPerMission}`,
    });

    res.json(next);
  });

  // Mount Vite in dev or serve dist/ in production
  const isProduction = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(process.cwd(), 'dist/index.html'));
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NURA DEV v${NURA_VERSION} em execução em http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Falha ao inicializar servidor NURA DEV:', err);
  process.exit(1);
});
