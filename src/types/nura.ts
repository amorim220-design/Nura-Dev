export type AgentId =
  | 'coordenador'
  | 'desenvolvedor'
  | 'designer'
  | 'depurador'
  | 'seguranca'
  | 'testador'
  | 'documentador'
  | 'compilador';

export type AgentStatus =
  | 'disponivel'
  | 'executando'
  | 'pausado'
  | 'aguardando_aprovacao'
  | 'erro'
  | 'nao_conectado';

export type OperationMode =
  | 'economico'
  | 'equilibrado'
  | 'avancado'
  | 'autonomo'
  | 'manual';

export type AIProviderId =
  | 'gemini'
  | 'openai'
  | 'codex_cli'
  | 'claude'
  | 'deepseek'
  | 'ollama'
  | 'local';

export interface AIProviderInfo {
  id: AIProviderId;
  name: string;
  status: 'conectado' | 'chave_ausente' | 'nao_conectado';
  statusLabel: string;
  description: string;
  models: Array<{
    id: string;
    label: string;
    tier: 'economico' | 'equilibrado' | 'avancado';
    available: boolean;
  }>;
}

export interface AgentConfig {
  id: AgentId;
  code: string;
  name: string;
  roleTitle: string;
  description: string;
  v01Priority: 'ativo' | 'suporte_chat' | 'ponte_local';
  accentColor: string;
  providerId: AIProviderId;
  modelId: string;
  status: AgentStatus;
  currentMissionId: string | null;
  currentTaskSummary: string | null;
  tokensUsed: number;
  callsCount: number;
  lastActiveAt: string | null;
}

export interface ProjectFile {
  path: string;
  content: string;
  language: string;
  updatedAt: string;
  updatedBy: string;
  isControlDoc?: boolean;
}

export interface FileSnapshot {
  id: string;
  projectId: string;
  createdAt: string;
  label: string;
  author: string;
  missionId?: string;
  files: Record<string, string>;
}

export interface ChatMessage {
  id: string;
  projectId: string;
  agentId: AgentId;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: string;
  modelUsed?: string;
  tokensUsed?: number;
  error?: boolean;
}

export interface AgentHandoffMessage {
  id: string;
  projectId: string;
  missionId: string;
  fromAgent: AgentId | 'usuario';
  toAgent: AgentId | 'usuario';
  stage: MissionStage;
  summary: string;
  details?: string;
  createdAt: string;
}

export type MissionStatus =
  | 'pendente'
  | 'em_andamento'
  | 'aguardando_aprovacao'
  | 'pausada'
  | 'concluida'
  | 'erro'
  | 'interrompida';

export type MissionStage =
  | 'solicitacao'
  | 'planejamento'
  | 'distribuicao'
  | 'implementacao'
  | 'auditoria'
  | 'revisao'
  | 'testes'
  | 'documentacao'
  | 'entrega';

export interface SubTask {
  id: string;
  title: string;
  description: string;
  assignedAgent: AgentId;
  targetFiles: string[];
  parallelGroup: number;
  status: 'pendente' | 'executando' | 'concluida' | 'revisao' | 'erro' | 'pausada';
  outputSummary?: string;
}

export interface AuditFinding {
  severity: 'critica' | 'alta' | 'media' | 'baixa';
  file?: string;
  description: string;
  recommendation: string;
}

export interface PendingFileChange {
  path: string;
  action: 'create' | 'update';
  content: string;
  summary: string;
}

export interface Mission {
  id: string;
  projectId: string;
  title: string;
  objective: string;
  status: MissionStatus;
  currentStage: MissionStage;
  mode: OperationMode;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  planSummary?: string;
  subTasks: SubTask[];
  auditVerdict?: 'aprovado' | 'ajustes_necessarios' | 'pendente';
  auditFindings: AuditFinding[];
  reviewCycles: number;
  pendingApproval?: {
    reason: string;
    requestedAt: string;
    proposedChanges: PendingFileChange[];
    criticalOperation?: boolean;
  };
  nextRecommendedMission?: string;
  tokensUsed: number;
  callsMade: number;
  errorMessage?: string;
  checkpointNote?: string;
}

export interface ActivityEntry {
  id: string;
  projectId: string;
  missionId?: string;
  agentId: AgentId | 'sistema' | 'usuario';
  level: 'info' | 'sucesso' | 'aviso' | 'erro';
  action: string;
  details: string;
  tokensUsed?: number;
  createdAt: string;
}

export interface TechnicalDecision {
  id: string;
  title: string;
  rationale: string;
  author: AgentId | 'usuario';
  createdAt: string;
}

export interface TestRecord {
  id: string;
  name: string;
  status: 'nao_executado' | 'aprovado' | 'falhou';
  details: string;
  executedAt: string;
}

export interface ProjectMemory {
  contextSummary: string;
  architectureNotes: string[];
  decisions: TechnicalDecision[];
  pendingItems: string[];
  lastCheckpoint: string | null;
  lastMissionId: string | null;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  languages: string[];
  objectives: string[];
  githubRepo: string;
  version: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  files: ProjectFile[];
  memory: ProjectMemory;
  testRecords: TestRecord[];
  technicalReports: Array<{
    id: string;
    title: string;
    summary: string;
    author: AgentId | 'sistema';
    createdAt: string;
  }>;
  tokensUsed: number;
}

export interface SafetySettings {
  operationMode: OperationMode;
  tokenBudgetLimit: number;
  maxCallsPerMission: number;
  maxReviewCycles: number;
  requireApprovalBeforeFileWrite: boolean;
  requireApprovalBeforeDelete: boolean;
  autoSnapshotBeforeWrite: boolean;
  allowParallelExecution: boolean;
}

export interface LocalBridgeStatus {
  optional: boolean;
  connected: boolean;
  statusLabel: string;
  endpointConfigured: boolean;
  os: string | null;
  lastCheckedAt: string | null;
  latencyMs: number | null;
  capabilities: {
    filesystem: boolean;
    git: boolean;
    codexCli: boolean;
    compilers: boolean;
    terminalShell: boolean;
  };
  message: string;
}

export interface NuraState {
  activeProjectId: string;
  projects: Project[];
  agents: AgentConfig[];
  missions: Mission[];
  chats: ChatMessage[];
  handoffs: AgentHandoffMessage[];
  activities: ActivityEntry[];
  snapshots: FileSnapshot[];
  settings: SafetySettings;
  globalPaused: boolean;
  totalTokensUsed: number;
  totalErrors: number;
}

export interface SystemStatusResponse {
  geminiConfigured: boolean;
  providers: AIProviderInfo[];
  localBridge: LocalBridgeStatus;
  serverTime: string;
  version: string;
}
