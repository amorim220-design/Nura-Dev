import { useCallback, useEffect, useState } from 'react';
import { Maximize2, Menu, Minimize2, Plus, X } from 'lucide-react';
import type {
  AgentId,
  AIProviderId,
  NuraState,
  Project,
  SafetySettings,
  SystemStatusResponse,
} from './types/nura';
import { nuraApi } from './services/api';
import { Sidebar, type NavSection } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { ProjectsView } from './components/ProjectsView';
import { AgentsView } from './components/AgentsView';
import { MissionsView } from './components/MissionsView';
import { IdeWorkspaceView } from './components/IdeWorkspaceView';
import { SettingsView } from './components/SettingsView';
import { NewProjectModal } from './components/NewProjectModal';
import { NewMissionModal } from './components/NewMissionModal';

const SECTION_LABELS: Record<NavSection, string> = {
  dashboard: 'Dashboard',
  projetos: 'Projetos',
  agentes: 'Equipe de Agentes',
  missoes: 'Orquestração e Missões',
  ide: 'Ambiente de Desenvolvimento',
  configuracoes: 'Configurações e Segurança',
};

export default function App() {
  const [state, setState] = useState<NuraState | null>(null);
  const [systemStatus, setSystemStatus] = useState<SystemStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'info' | 'error'; text: string } | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [newMissionOpen, setNewMissionOpen] = useState(false);
  const [ideTargetFile, setIdeTargetFile] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [testingBridge, setTestingBridge] = useState(false);

  const fetchInitial = useCallback(async () => {
    try {
      const [stateResult, statusResult] = await Promise.allSettled([
        nuraApi.getState(),
        nuraApi.getSystemStatus(),
      ]);

      if (stateResult.status === 'rejected') {
        throw stateResult.reason;
      }

      setState(stateResult.value);
      if (statusResult.status === 'fulfilled') {
        setSystemStatus(statusResult.value);
      } else {
        setSystemStatus({
          geminiConfigured: true,
          providers: [],
          localBridge: {
            optional: true,
            connected: false,
            statusLabel: 'Bridge desconectado',
            endpointConfigured: false,
            os: null,
            lastCheckedAt: null,
            latencyMs: null,
            capabilities: {
              filesystem: false,
              git: false,
              codexCli: false,
              compilers: false,
              terminalShell: false,
            },
            message:
              'Serviço local opcional não conectado. O NURA DEV inicializou normalmente com Gemini.',
          },
          serverTime: new Date().toISOString(),
          version: '0.1.0',
        });
      }
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Falha ao conectar com o servidor NURA DEV.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInitial();
  }, [fetchInitial]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const showNotice = (type: 'info' | 'error', text: string) => {
    setBanner({ type, text });
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      showNotice('info', 'Modo tela cheia indisponível neste navegador ou iframe incorporado.');
    }
  };

  const handleSelectProject = async (projectId: string) => {
    try {
      const next = await nuraApi.selectProject(projectId);
      setState(next);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Erro ao trocar projeto.');
    }
  };

  const handleCreateProject = async (payload: {
    name: string;
    description: string;
    languages: string[];
    objectives: string[];
    githubRepo: string;
    version: string;
    files?: Array<{ path: string; content: string }>;
  }) => {
    const res = await nuraApi.createProject(payload);
    setState(res.state);
    showNotice('info', `Projeto "${res.project.name}" criado com memória isolada e 6 documentos de controle.`);
  };

  const handleUpdateProject = async (
    projectId: string,
    payload: Partial<Pick<Project, 'name' | 'description' | 'languages' | 'objectives' | 'githubRepo' | 'version' | 'archived'>>
  ) => {
    try {
      const next = await nuraApi.updateProject(projectId, payload);
      setState(next);
      showNotice('info', 'Projeto atualizado.');
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Erro ao atualizar projeto.');
    }
  };

  const handleStartMission = async (payload: { title: string; objective: string }) => {
    if (!state) return;
    setBusyAction('mission');
    try {
      const res = await nuraApi.startMission({
        projectId: state.activeProjectId,
        title: payload.title,
        objective: payload.objective,
      });
      setState(res.state);
      setActiveSection('missoes');
      showNotice(
        'info',
        res.mission.status === 'aguardando_aprovacao'
          ? 'Missão pausada aguardando sua aprovação manual das alterações propostas.'
          : `Missão "${res.mission.title}" finalizada com auditoria (${res.mission.auditVerdict}).`
      );
    } catch (err) {
      const refreshed = await nuraApi.getState().catch(() => null);
      if (refreshed) setState(refreshed);
      throw err;
    } finally {
      setBusyAction(null);
    }
  };

  const handleResumeMission = async (missionId: string) => {
    setBusyAction('resume');
    try {
      const res = await nuraApi.resumeMission(missionId);
      setState(res.state);
      showNotice('info', `Missão "${res.mission.title}" retomada com sucesso.`);
    } catch (err) {
      const refreshed = await nuraApi.getState().catch(() => null);
      if (refreshed) setState(refreshed);
      showNotice('error', err instanceof Error ? err.message : 'Erro ao retomar missão.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleContinueWhereLeftOff = async () => {
    if (!state) return;
    const resumable = state.missions.find(
      (m) => m.status === 'pausada' || m.status === 'erro'
    );
    const pendingApproval = state.missions.find((m) => m.status === 'aguardando_aprovacao');

    if (pendingApproval) {
      if (pendingApproval.projectId !== state.activeProjectId) {
        await handleSelectProject(pendingApproval.projectId);
      }
      setActiveSection('missoes');
      showNotice('info', 'Revise e aprove ou rejeite as alterações pendentes desta missão.');
      return;
    }

    if (resumable) {
      if (resumable.projectId !== state.activeProjectId) {
        await handleSelectProject(resumable.projectId);
      }
      setActiveSection('missoes');
      await handleResumeMission(resumable.id);
      return;
    }

    setActiveSection('ide');
    showNotice('info', 'Contexto do projeto ativo recuperado no Ambiente de Desenvolvimento.');
  };

  const handleToggleGlobalPause = async () => {
    if (!state) return;
    try {
      const next = state.globalPaused
        ? await nuraApi.resumeAllOperations()
        : await nuraApi.pauseAllOperations();
      setState(next);
      showNotice(
        'info',
        next.globalPaused
          ? 'Todas as operações foram pausadas com segurança.'
          : 'Operações retomadas.'
      );
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Erro ao alternar pausa global.');
    }
  };

  const handleApproveMission = async (missionId: string) => {
    setBusyAction('approve');
    try {
      const res = await nuraApi.approveMission(missionId);
      setState(res.state);
      showNotice('info', 'Alterações aprovadas, gravadas com snapshot e auditadas.');
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Erro ao aprovar alterações.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRejectMission = async (missionId: string) => {
    try {
      const res = await nuraApi.rejectMission(missionId);
      setState(res.state);
      showNotice('info', 'Alterações propostas foram rejeitadas. Nenhum arquivo foi modificado.');
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Erro ao rejeitar alterações.');
    }
  };

  const handleUpdateAgent = async (
    agentId: AgentId,
    payload: { action?: 'iniciar' | 'pausar' | 'interromper'; modelId?: string; providerId?: AIProviderId }
  ) => {
    try {
      const next = await nuraApi.updateAgent(agentId, payload);
      setState(next);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Erro ao atualizar agente.');
    }
  };

  const handleSendAgentChat = async (agentId: AgentId, message: string) => {
    if (!state) return;
    const res = await nuraApi.sendAgentChat(agentId, state.activeProjectId, message);
    setState(res.state);
  };

  const handleSaveFile = async (projectId: string, filePath: string, content: string) => {
    try {
      const next = await nuraApi.saveFile(projectId, filePath, content);
      setState(next);
      showNotice('info', `Arquivo ${filePath} salvo com snapshot prévio.`);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Erro ao salvar arquivo.');
    }
  };

  const handleDeleteFile = async (projectId: string, filePath: string) => {
    try {
      const next = await nuraApi.deleteFile(projectId, filePath);
      setState(next);
      showNotice('info', `Arquivo ${filePath} excluído (backup preservado nos snapshots).`);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Erro ao excluir arquivo.');
    }
  };

  const handleCreateSnapshot = async (projectId: string, label: string) => {
    try {
      const res = await nuraApi.createSnapshot(projectId, label);
      setState(res.state);
      showNotice('info', 'Snapshot criado com sucesso.');
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Erro ao criar snapshot.');
    }
  };

  const handleRestoreSnapshot = async (projectId: string, snapshotId: string) => {
    try {
      const next = await nuraApi.restoreSnapshot(projectId, snapshotId);
      setState(next);
      showNotice('info', 'Projeto revertido para o snapshot selecionado.');
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Erro ao reverter snapshot.');
    }
  };

  const handleUpdateSettings = async (settings: Partial<SafetySettings>) => {
    try {
      const next = await nuraApi.updateSettings(settings);
      setState(next);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Erro ao salvar configurações.');
    }
  };

  const handleTestLocalBridge = async () => {
    if (testingBridge) return null;
    setTestingBridge(true);
    try {
      const res = await nuraApi.testLocalBridge();
      setSystemStatus(res.systemStatus);
      setState(res.state);
      showNotice('info', `${res.localBridge.statusLabel}: ${res.localBridge.message}`);
      return res.localBridge;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Erro ao testar conexão com o NURA Local Bridge.';
      showNotice('error', errMsg);
      return null;
    } finally {
      setTestingBridge(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#090B10] text-slate-200 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <p className="font-display text-lg font-semibold text-slate-100">NURA DEV</p>
          <p className="text-xs text-slate-400">Carregando workspace persistente...</p>
        </div>
      </div>
    );
  }

  if (loadError || !state) {
    return (
      <div className="min-h-screen bg-[#090B10] text-slate-200 flex items-center justify-center p-6">
        <div className="max-w-md rounded-xl border border-red-500/30 bg-[#0F131A] p-6 space-y-3 text-center">
          <h1 className="font-display text-lg font-semibold text-red-300">
            Falha ao inicializar NURA DEV
          </h1>
          <p className="text-xs text-slate-400">{loadError}</p>
          <button
            type="button"
            onClick={fetchInitial}
            className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950"
          >
            Tentar novamente
          </button>
        </div>
      </div>
    );
  }

  const activeProject = state.projects.find((p) => p.id === state.activeProjectId);
  const pendingApprovalCount = state.missions.filter((m) => m.status === 'aguardando_aprovacao').length;

  return (
    <div className="min-h-screen bg-[#090B10] text-slate-100 flex">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        projects={state.projects}
        activeProjectId={state.activeProjectId}
        onSelectProject={handleSelectProject}
        pendingApprovalCount={pendingApprovalCount}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Contextual Top Bar */}
        <header className="h-14 shrink-0 border-b border-[#1F2633] bg-[#0D1117]/95 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu de navegação"
              className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#242D3C] text-slate-300 hover:bg-[#161E2B]"
            >
              <Menu className="h-4 w-4" />
            </button>
            <nav aria-label="Localização atual" className="flex items-center gap-2 text-xs text-slate-400 truncate">
              <span className="truncate max-w-[160px] sm:max-w-[260px] text-slate-300 font-medium">
                {activeProject?.name ?? 'Workspace'}
              </span>
              <span aria-hidden="true" className="text-slate-600">/</span>
              <span className="text-slate-100 font-medium whitespace-nowrap">
                {SECTION_LABELS[activeSection]}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Sair da tela cheia' : 'Ativar tela cheia'}
              title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#242D3C] text-slate-400 hover:bg-[#161E2B] hover:text-slate-100 transition-colors"
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
            {activeSection !== 'dashboard' && (
              <button
                type="button"
                onClick={() => setNewMissionOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 transition-colors whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Nova Missão
              </button>
            )}
          </div>
        </header>

        {banner && (
          <div
            role={banner.type === 'error' ? 'alert' : 'status'}
            className={`px-4 lg:px-6 py-2.5 text-xs flex items-center justify-between gap-3 border-b ${
              banner.type === 'error'
                ? 'bg-red-500/10 border-red-500/25 text-red-200'
                : 'bg-sky-500/10 border-sky-500/25 text-sky-200'
            }`}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              aria-label="Fechar aviso"
              className="text-slate-400 hover:text-slate-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          {activeSection === 'dashboard' && (
            <DashboardView
              state={state}
              systemStatus={systemStatus}
              busyAction={busyAction}
              testingBridge={testingBridge}
              onTestLocalBridge={handleTestLocalBridge}
              onNewProject={() => setNewProjectOpen(true)}
              onNewMission={() => setNewMissionOpen(true)}
              onContinueWhereLeftOff={handleContinueWhereLeftOff}
              onToggleGlobalPause={handleToggleGlobalPause}
              onSelectProjectAndNavigate={async (projectId, section) => {
                await handleSelectProject(projectId);
                setActiveSection(section);
              }}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === 'projetos' && (
            <ProjectsView
              state={state}
              onNewProject={() => setNewProjectOpen(true)}
              onImportProject={handleCreateProject}
              onSelectProject={handleSelectProject}
              onUpdateProject={handleUpdateProject}
              onOpenFileInIde={async (projectId, filePath) => {
                if (projectId !== state.activeProjectId) {
                  await handleSelectProject(projectId);
                }
                setIdeTargetFile(filePath);
                setActiveSection('ide');
              }}
            />
          )}

          {activeSection === 'agentes' && (
            <AgentsView
              state={state}
              systemStatus={systemStatus}
              onUpdateAgent={handleUpdateAgent}
              onSendChat={handleSendAgentChat}
            />
          )}

          {activeSection === 'missoes' && (
            <MissionsView
              state={state}
              busyAction={busyAction}
              onStartMission={handleStartMission}
              onResumeMission={handleResumeMission}
              onApproveMission={handleApproveMission}
              onRejectMission={handleRejectMission}
              onOpenIde={() => setActiveSection('ide')}
            />
          )}

          {activeSection === 'ide' && (
            <IdeWorkspaceView
              state={state}
              systemStatus={systemStatus}
              testingBridge={testingBridge}
              onTestLocalBridge={handleTestLocalBridge}
              initialFilePath={ideTargetFile}
              onSaveFile={handleSaveFile}
              onDeleteFile={handleDeleteFile}
              onCreateSnapshot={handleCreateSnapshot}
              onRestoreSnapshot={handleRestoreSnapshot}
            />
          )}

          {activeSection === 'configuracoes' && (
            <SettingsView
              state={state}
              systemStatus={systemStatus}
              testingBridge={testingBridge}
              onTestLocalBridge={handleTestLocalBridge}
              onUpdateSettings={handleUpdateSettings}
            />
          )}
        </main>
      </div>

      <NewProjectModal
        open={newProjectOpen}
        onClose={() => setNewProjectOpen(false)}
        onSubmit={handleCreateProject}
      />

      <NewMissionModal
        open={newMissionOpen}
        onClose={() => setNewMissionOpen(false)}
        activeProject={activeProject}
        operationMode={state.settings.operationMode}
        onSubmit={handleStartMission}
      />
    </div>
  );
}
