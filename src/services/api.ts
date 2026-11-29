import JSZip from 'jszip';
import type {
  AgentId,
  AIProviderId,
  ChatMessage,
  LocalBridgeStatus,
  Mission,
  NuraState,
  Project,
  SafetySettings,
  SystemStatusResponse,
} from '../types/nura';

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg = typeof data?.error === 'string' ? data.error : `Erro HTTP ${res.status}`;
    throw new Error(errMsg);
  }
  return data as T;
}

export const nuraApi = {
  getSystemStatus(): Promise<SystemStatusResponse> {
    return requestJson<SystemStatusResponse>('/api/system/status');
  },

  testLocalBridge(): Promise<{
    localBridge: LocalBridgeStatus;
    systemStatus: SystemStatusResponse;
    state: NuraState;
  }> {
    return requestJson('/api/local-bridge/test', { method: 'POST' });
  },

  getState(): Promise<NuraState> {
    return requestJson<NuraState>('/api/state');
  },

  selectProject(projectId: string): Promise<NuraState> {
    return requestJson<NuraState>('/api/projects/select', {
      method: 'POST',
      body: JSON.stringify({ projectId }),
    });
  },

  createProject(payload: {
    name: string;
    description: string;
    languages: string[];
    objectives: string[];
    githubRepo: string;
    version: string;
    files?: Array<{ path: string; content: string }>;
  }): Promise<{ project: Project; state: NuraState }> {
    return requestJson('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateProject(
    projectId: string,
    payload: Partial<Pick<Project, 'name' | 'description' | 'languages' | 'objectives' | 'githubRepo' | 'version' | 'archived'>>
  ): Promise<NuraState> {
    return requestJson<NuraState>(`/api/projects/${encodeURIComponent(projectId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  saveFile(projectId: string, filePath: string, content: string): Promise<NuraState> {
    return requestJson<NuraState>(`/api/projects/${encodeURIComponent(projectId)}/files`, {
      method: 'PUT',
      body: JSON.stringify({ path: filePath, content }),
    });
  },

  deleteFile(projectId: string, filePath: string): Promise<NuraState> {
    return requestJson<NuraState>(`/api/projects/${encodeURIComponent(projectId)}/files`, {
      method: 'DELETE',
      body: JSON.stringify({ path: filePath, confirmed: true }),
    });
  },

  createSnapshot(projectId: string, label: string): Promise<{ state: NuraState }> {
    return requestJson(`/api/projects/${encodeURIComponent(projectId)}/snapshots`, {
      method: 'POST',
      body: JSON.stringify({ label }),
    });
  },

  restoreSnapshot(projectId: string, snapshotId: string): Promise<NuraState> {
    return requestJson<NuraState>(
      `/api/projects/${encodeURIComponent(projectId)}/snapshots/${encodeURIComponent(snapshotId)}/restore`,
      { method: 'POST' }
    );
  },

  updateAgent(
    agentId: AgentId,
    payload: { action?: 'iniciar' | 'pausar' | 'interromper'; modelId?: string; providerId?: AIProviderId }
  ): Promise<NuraState> {
    return requestJson<NuraState>(`/api/agents/${encodeURIComponent(agentId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  sendAgentChat(
    agentId: AgentId,
    projectId: string,
    message: string
  ): Promise<{ userMessage: ChatMessage; assistantMessage: ChatMessage; state: NuraState }> {
    return requestJson(`/api/agents/${encodeURIComponent(agentId)}/chat`, {
      method: 'POST',
      body: JSON.stringify({ projectId, message }),
    });
  },

  startMission(payload: {
    projectId: string;
    title?: string;
    objective: string;
  }): Promise<{ mission: Mission; state: NuraState }> {
    return requestJson('/api/missions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  resumeMission(missionId: string): Promise<{ mission: Mission; state: NuraState }> {
    return requestJson(`/api/missions/${encodeURIComponent(missionId)}/resume`, {
      method: 'POST',
    });
  },

  approveMission(missionId: string): Promise<{ mission: Mission; state: NuraState }> {
    return requestJson(`/api/missions/${encodeURIComponent(missionId)}/approve`, {
      method: 'POST',
    });
  },

  rejectMission(missionId: string): Promise<{ mission: Mission; state: NuraState }> {
    return requestJson(`/api/missions/${encodeURIComponent(missionId)}/reject`, {
      method: 'POST',
    });
  },

  pauseAllOperations(): Promise<NuraState> {
    return requestJson<NuraState>('/api/operations/pause-all', { method: 'POST' });
  },

  resumeAllOperations(): Promise<NuraState> {
    return requestJson<NuraState>('/api/operations/resume-all', { method: 'POST' });
  },

  updateSettings(settings: Partial<SafetySettings>): Promise<NuraState> {
    return requestJson<NuraState>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(settings),
    });
  },
};

export function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function exportProjectAsZip(project: Project): Promise<void> {
  const zip = new JSZip();
  for (const file of project.files) {
    zip.file(file.path, file.content);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const slug = project.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'nura-projeto';
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${slug}-v${project.version}.zip`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
