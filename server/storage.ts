import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  ActivityEntry,
  FileSnapshot,
  NuraState,
  Project,
} from '../src/types/nura';
import {
  createInitialAgents,
  DEFAULT_SAFETY_SETTINGS,
  syncProjectControlDocs,
} from '../src/lib/nuraCore';

const DATA_DIR = path.resolve(process.cwd(), '.nura-data');
const STATE_FILE = path.resolve(DATA_DIR, 'state.json');

function assertInsideDataDir(targetPath: string): void {
  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Operação bloqueada fora do diretório de dados isolado.');
  }
}

export function createStarterProject(nowIso: string): Project {
  const baseProject: Project = {
    id: 'proj-nura-starter',
    name: 'NURA Starter Workspace',
    description:
      'Projeto inicial pronto para receber missões dos agentes NURA DEV. Edite os arquivos, crie novas missões ou importe seu próprio projeto.',
    languages: ['TypeScript', 'HTML', 'CSS'],
    objectives: [
      'Estruturar arquitetura limpa e modular',
      'Validar entregas com revisão do Auditor antes da conclusão',
      'Manter documentação técnica de controle sempre sincronizada',
    ],
    githubRepo: '',
    version: '0.1.0',
    archived: false,
    createdAt: nowIso,
    updatedAt: nowIso,
    files: [
      {
        path: 'index.html',
        language: 'html',
        updatedAt: nowIso,
        updatedBy: 'sistema',
        content: `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>NURA Starter Workspace</title>
  <style>
    body {
      margin: 0;
      font-family: system-ui, -apple-system, sans-serif;
      background: #0b0e14;
      color: #e6ebf5;
      display: grid;
      place-items: center;
      min-height: 100vh;
    }
    main {
      max-width: 560px;
      padding: 32px;
      border: 1px solid #1f2937;
      border-radius: 12px;
      background: #111622;
    }
    h1 { margin: 0 0 8px; font-size: 1.5rem; color: #38bdf8; }
    p { margin: 0; color: #94a3b8; line-height: 1.6; }
  </style>
</head>
<body>
  <main>
    <h1>NURA Starter Workspace</h1>
    <p>Pré-visualização ativa. Solicite ao Coordenador e ao Desenvolvedor para evoluir esta aplicação.</p>
  </main>
</body>
</html>`,
      },
      {
        path: 'src/index.ts',
        language: 'typescript',
        updatedAt: nowIso,
        updatedBy: 'sistema',
        content: `export interface AppConfig {
  name: string;
  version: string;
  environment: 'development' | 'production';
}

export const config: AppConfig = {
  name: 'NURA Starter Workspace',
  version: '0.1.0',
  environment: 'development',
};

export function formatGreeting(target: string): string {
  return \`[\${config.name} v\${config.version}] Pronto para desenvolver: \${target}\`;
}
`,
      },
      {
        path: 'README.md',
        language: 'markdown',
        updatedAt: nowIso,
        updatedBy: 'sistema',
        content: `# NURA Starter Workspace

Espaço de trabalho inicial da central **NURA DEV**.

## Como usar
1. Crie uma nova missão no Dashboard ou na aba **Missões**.
2. O **Coordenador** dividirá seu objetivo em etapas técnicas.
3. O **Desenvolvedor** criará ou atualizará os arquivos com snapshot automático.
4. O **Auditor** revisará o código gerado antes da entrega final.
`,
      },
    ],
    memory: {
      contextSummary:
        'Projeto inicial vazio de missões. Estrutura base em TypeScript e HTML preparada para evolução coordenada.',
      architectureNotes: [
        'Separação entre ponto de entrada src/index.ts e visualização web index.html.',
      ],
      decisions: [],
      pendingItems: ['Definir primeira missão técnica com o Coordenador'],
      lastCheckpoint: null,
      lastMissionId: null,
    },
    testRecords: [],
    technicalReports: [],
    tokensUsed: 0,
  };

  return syncProjectControlDocs(baseProject, [], createInitialAgents(), nowIso);
}

function createInitialState(): NuraState {
  const nowIso = new Date().toISOString();
  const agents = createInitialAgents();
  const starterProject = createStarterProject(nowIso);

  const initialSnapshot: FileSnapshot = {
    id: 'snap-initial-starter',
    projectId: starterProject.id,
    createdAt: nowIso,
    label: 'Snapshot inicial do workspace',
    author: 'sistema',
    files: Object.fromEntries(starterProject.files.map((f) => [f.path, f.content])),
  };

  return {
    activeProjectId: starterProject.id,
    projects: [starterProject],
    agents,
    missions: [],
    chats: [],
    handoffs: [],
    activities: [],
    snapshots: [initialSnapshot],
    settings: { ...DEFAULT_SAFETY_SETTINGS },
    globalPaused: false,
    totalTokensUsed: 0,
    totalErrors: 0,
  };
}

class NuraStorage {
  private state: NuraState;

  constructor() {
    this.state = this.loadFromDisk();
  }

  private loadFromDisk(): NuraState {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      assertInsideDataDir(STATE_FILE);
      if (fs.existsSync(STATE_FILE)) {
        const raw = fs.readFileSync(STATE_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as NuraState;
        if (parsed && Array.isArray(parsed.projects) && Array.isArray(parsed.agents)) {
          // Reset any stale 'executando' states left over from a previous server crash/restart
          for (const agent of parsed.agents) {
            if (agent.status === 'executando') {
              agent.status = agent.id === 'compilador' ? 'nao_conectado' : 'disponivel';
              agent.currentTaskSummary = null;
            }
          }
          for (const mission of parsed.missions ?? []) {
            if (mission.status === 'em_andamento') {
              mission.status = 'pausada';
              mission.checkpointNote =
                'Missão pausada após reinicialização do servidor. Use "Continuar de Onde Parou" para retomar.';
            }
          }
          return parsed;
        }
      }
    } catch (error) {
      console.error('Erro ao carregar estado persistido do NURA DEV, recriando estado base:', error);
    }

    const fresh = createInitialState();
    this.saveToDisk(fresh);
    return fresh;
  }

  private saveToDisk(nextState: NuraState): void {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    assertInsideDataDir(STATE_FILE);
    const tempPath = path.resolve(DATA_DIR, `state.${crypto.randomBytes(4).toString('hex')}.tmp`);
    assertInsideDataDir(tempPath);
    fs.writeFileSync(tempPath, JSON.stringify(nextState, null, 2), 'utf-8');
    fs.renameSync(tempPath, STATE_FILE);
  }

  getState(): NuraState {
    return this.state;
  }

  mutate(updater: (draft: NuraState) => void): NuraState {
    updater(this.state);
    this.saveToDisk(this.state);
    return this.state;
  }

  createSnapshot(projectId: string, label: string, author: string, missionId?: string): FileSnapshot | null {
    const project = this.state.projects.find((p) => p.id === projectId);
    if (!project) return null;
    const snapshot: FileSnapshot = {
      id: `snap-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      projectId,
      createdAt: new Date().toISOString(),
      label,
      author,
      missionId,
      files: Object.fromEntries(project.files.map((f) => [f.path, f.content])),
    };
    this.mutate((draft) => {
      draft.snapshots.unshift(snapshot);
      // Keep last 40 snapshots per project to preserve disk/memory
      const perProjectCount = new Map<string, number>();
      draft.snapshots = draft.snapshots.filter((s) => {
        const count = (perProjectCount.get(s.projectId) ?? 0) + 1;
        perProjectCount.set(s.projectId, count);
        return count <= 40;
      });
    });
    return snapshot;
  }

  logActivity(entry: Omit<ActivityEntry, 'id' | 'createdAt'>): ActivityEntry {
    const fullEntry: ActivityEntry = {
      ...entry,
      id: `act-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      createdAt: new Date().toISOString(),
    };
    this.mutate((draft) => {
      draft.activities.unshift(fullEntry);
      if (draft.activities.length > 300) {
        draft.activities = draft.activities.slice(0, 300);
      }
      if (fullEntry.level === 'erro') {
        draft.totalErrors += 1;
      }
    });
    return fullEntry;
  }
}

export const nuraStorage = new NuraStorage();
