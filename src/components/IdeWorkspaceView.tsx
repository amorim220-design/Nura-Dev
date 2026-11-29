import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import Editor, { DiffEditor, loader, type Monaco } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import {
  Camera,
  Eye,
  FileCode2,
  FilePlus,
  GitCompare,
  History,
  RotateCcw,
  Save,
  Search,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import type { LocalBridgeStatus, NuraState, SystemStatusResponse } from '../types/nura';
import { exportProjectAsZip } from '../services/api';

// Configure Monaco locally so zero external CDN requests are needed
loader.config({ monaco });

function defineNuraTheme(m: Monaco): void {
  m.editor.defineTheme('nura-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [],
    colors: {
      'editor.background': '#0B0E14',
      'editor.lineHighlightBackground': '#131924',
      'editorLineNumber.foreground': '#475569',
      'editorLineNumber.activeForeground': '#38BDF8',
      'editorGutter.background': '#0B0E14',
    },
  });
}

interface IdeWorkspaceViewProps {
  state: NuraState;
  systemStatus: SystemStatusResponse | null;
  testingBridge: boolean;
  onTestLocalBridge: () => Promise<LocalBridgeStatus | null>;
  initialFilePath?: string | null;
  onSaveFile: (projectId: string, path: string, content: string) => Promise<void>;
  onDeleteFile: (projectId: string, path: string) => Promise<void>;
  onCreateSnapshot: (projectId: string, label: string) => Promise<void>;
  onRestoreSnapshot: (projectId: string, snapshotId: string) => Promise<void>;
}

interface TerminalLine {
  id: string;
  type: 'info' | 'cmd' | 'warn' | 'output';
  text: string;
}

export function IdeWorkspaceView({
  state,
  systemStatus,
  testingBridge,
  onTestLocalBridge,
  initialFilePath,
  onSaveFile,
  onDeleteFile,
  onCreateSnapshot,
  onRestoreSnapshot,
}: IdeWorkspaceViewProps) {
  const project = state.projects.find((p) => p.id === state.activeProjectId) ?? state.projects[0];
  const projectSnapshots = state.snapshots.filter((s) => s.projectId === project?.id);
  const projectActivities = state.activities.filter((a) => a.projectId === project?.id);

  const [leftTab, setLeftTab] = useState<'arquivos' | 'pesquisa' | 'snapshots'>('arquivos');
  const [centerMode, setCenterMode] = useState<'editor' | 'diff' | 'preview'>('editor');
  const [bottomTab, setBottomTab] = useState<'terminal' | 'console'>('terminal');

  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [activeFilePath, setActiveFilePath] = useState<string>('');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [newFileOpen, setNewFileOpen] = useState(false);
  const [newFilePath, setNewFilePath] = useState('');
  const [fileToDelete, setFileToDelete] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string>('');

  const [terminalInput, setTerminalInput] = useState('');
  const [commandHistory, setCommandHistory] = useState<string[]>([]);
  const [historyCursor, setHistoryCursor] = useState<number>(-1);
  const terminalScrollRef = useRef<HTMLDivElement | null>(null);
  const [terminalLines, setTerminalLines] = useState<TerminalLine[]>([
    {
      id: 'init-1',
      type: 'warn',
      text: '[BRIDGE DESCONECTADO] NURA Local Bridge (opcional) não está conectado. Acesso ao computador, comandos de shell e Codex CLI não são simulados.',
    },
    {
      id: 'init-2',
      type: 'info',
      text: 'Terminal de Diagnóstico NURA ativo. Digite "help" para listar comandos internos ou "bridge" para testar a conexão.',
    },
  ]);

  useEffect(() => {
    if (!project) return;
    const defaultPath =
      (initialFilePath && project.files.some((f) => f.path === initialFilePath) && initialFilePath) ||
      project.files.find((f) => !f.isControlDoc)?.path ||
      project.files[0]?.path ||
      '';
    if (defaultPath) {
      setActiveFilePath(defaultPath);
      setOpenTabs((prev) => (prev.includes(defaultPath) ? prev : [...prev.filter((p) => project.files.some((f) => f.path === p)), defaultPath]));
    }
  }, [project?.id, initialFilePath]);

  useEffect(() => {
    if (projectSnapshots.length > 0 && !projectSnapshots.some((s) => s.id === selectedSnapshotId)) {
      setSelectedSnapshotId(projectSnapshots[0].id);
    }
  }, [projectSnapshots, selectedSnapshotId]);

  useEffect(() => {
    if (terminalScrollRef.current) {
      terminalScrollRef.current.scrollTop = terminalScrollRef.current.scrollHeight;
    }
  }, [terminalLines]);

  const activeFile = project?.files.find((f) => f.path === activeFilePath) ?? null;
  const activeContent = activeFile ? (drafts[activeFile.path] ?? activeFile.content) : '';
  const isDirty = activeFile ? drafts[activeFile.path] !== undefined && drafts[activeFile.path] !== activeFile.content : false;

  const selectedSnapshot = projectSnapshots.find((s) => s.id === selectedSnapshotId) ?? projectSnapshots[0];
  const snapshotOriginalContent =
    activeFile && selectedSnapshot ? (selectedSnapshot.files[activeFile.path] ?? '') : '';

  const previewHtml = useMemo(() => {
    if (!project) return '';
    const htmlFile = project.files.find((f) => f.path.toLowerCase().endsWith('.html'));
    if (!htmlFile) {
      return `<!DOCTYPE html><html lang="pt-BR"><body style="margin:0;padding:24px;background:#090b10;color:#94a3b8;font-family:sans-serif"><h3>Nenhum arquivo HTML encontrado</h3><p>Crie um arquivo <code>index.html</code> neste projeto para visualizar a aplicação ao vivo aqui.</p></body></html>`;
    }
    let html = drafts[htmlFile.path] ?? htmlFile.content;
    const cssFiles = project.files.filter((f) => f.path.toLowerCase().endsWith('.css'));
    if (cssFiles.length > 0) {
      const styleBlock = cssFiles.map((c) => `<style>${drafts[c.path] ?? c.content}</style>`).join('\n');
      html = html.includes('</head>') ? html.replace('</head>', `${styleBlock}</head>`) : `${styleBlock}${html}`;
    }
    return html;
  }, [project, drafts]);

  const searchResults = useMemo(() => {
    if (!project || !searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase();
    const matches: Array<{ path: string; line: number; text: string }> = [];
    for (const file of project.files) {
      const lines = (drafts[file.path] ?? file.content).split('\n');
      lines.forEach((lineText, idx) => {
        if (lineText.toLowerCase().includes(q) && matches.length < 80) {
          matches.push({ path: file.path, line: idx + 1, text: lineText.trim() });
        }
      });
    }
    return matches;
  }, [project, searchQuery, drafts]);

  if (!project) return null;

  const openFile = (filePath: string) => {
    setActiveFilePath(filePath);
    setOpenTabs((prev) => (prev.includes(filePath) ? prev : [...prev, filePath]));
    if (centerMode === 'preview') setCenterMode('editor');
  };

  const closeTab = (filePath: string) => {
    const nextTabs = openTabs.filter((p) => p !== filePath);
    setOpenTabs(nextTabs);
    if (activeFilePath === filePath) {
      setActiveFilePath(nextTabs[nextTabs.length - 1] ?? '');
    }
  };

  const handleSaveCurrent = async () => {
    if (!activeFile || saving) return;
    setSaving(true);
    try {
      const contentToSave = drafts[activeFile.path] ?? activeFile.content;
      await onSaveFile(project.id, activeFile.path, contentToSave);
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[activeFile.path];
        return copy;
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateFile = async (e: FormEvent) => {
    e.preventDefault();
    const clean = newFilePath.trim();
    if (!clean) return;
    await onSaveFile(project.id, clean, `// Novo arquivo: ${clean}\n`);
    setNewFilePath('');
    setNewFileOpen(false);
    openFile(clean);
  };

  const handleConfirmDelete = async () => {
    if (!fileToDelete) return;
    await onDeleteFile(project.id, fileToDelete);
    closeTab(fileToDelete);
    setFileToDelete(null);
  };

  const handleTerminalBridgeTest = async () => {
    setTerminalLines((prev) => [
      ...prev,
      { id: `cmd-br-${Date.now()}`, type: 'info', text: 'Testando conexão com o NURA Local Bridge...' },
    ]);
    const result = await onTestLocalBridge();
    if (result) {
      setTerminalLines((prev) => [
        ...prev,
        {
          id: `out-br-${Date.now()}`,
          type: result.connected ? 'output' : 'warn',
          text: `[${result.statusLabel.toUpperCase()}] ${result.message}`,
        },
      ]);
    }
  };

  const runTerminalCommand = (rawCmd: string) => {
    const cmd = rawCmd.trim();
    if (!cmd) return;
    setCommandHistory((prev) => [cmd, ...prev].slice(0, 50));
    setHistoryCursor(-1);

    const nextLines: TerminalLine[] = [
      { id: `cmd-${Date.now()}`, type: 'cmd', text: `nura@${project.id}$ ${cmd}` },
    ];

    const lower = cmd.toLowerCase();
    if (lower === 'clear') {
      setTerminalLines([]);
      return;
    } else if (lower === 'bridge') {
      setTerminalLines((prev) => [...prev, ...nextLines].slice(-120));
      void handleTerminalBridgeTest();
      return;
    } else if (lower === 'help') {
      nextLines.push({
        id: `out-${Date.now()}`,
        type: 'output',
        text: 'Comandos internos disponíveis:\n  help      - Lista comandos suportados\n  status    - Exibe estado do NURA Local Bridge, API Gemini e orçamento\n  bridge    - Testa conexão real com o NURA Local Bridge\n  files     - Lista arquivos do projeto atual\n  missions  - Lista missões do projeto\n  memory    - Exibe resumo de memória isolada\n  export    - Exporta projeto em arquivo .zip\n  clear     - Limpa o terminal',
      });
    } else if (lower === 'status') {
      const bridgeLabel = systemStatus?.localBridge?.statusLabel ?? 'Bridge desconectado';
      nextLines.push({
        id: `out-${Date.now()}`,
        type: 'output',
        text: `Projeto: ${project.name} (v${project.version})\nAPI Gemini: ${systemStatus?.geminiConfigured ? 'Conectada' : 'Chave ausente'}\nNURA Local Bridge (opcional): ${bridgeLabel}\nModo: ${state.settings.operationMode}\nTokens reais consumidos: ${state.totalTokensUsed.toLocaleString('pt-BR')} / ${state.settings.tokenBudgetLimit.toLocaleString('pt-BR')}`,
      });
    } else if (lower === 'files') {
      nextLines.push({
        id: `out-${Date.now()}`,
        type: 'output',
        text: project.files.map((f) => `${f.isControlDoc ? '[CTRL]' : '[SRC] '} ${f.path}`).join('\n'),
      });
    } else if (lower === 'missions') {
      const pMissions = state.missions.filter((m) => m.projectId === project.id);
      nextLines.push({
        id: `out-${Date.now()}`,
        type: 'output',
        text:
          pMissions.length === 0
            ? 'Nenhuma missão registrada para este projeto.'
            : pMissions.map((m) => `[${m.status}] ${m.title} (${m.tokensUsed} tok)`).join('\n'),
      });
    } else if (lower === 'memory') {
      nextLines.push({
        id: `out-${Date.now()}`,
        type: 'output',
        text: `${project.memory.contextSummary}\nÚltimo checkpoint: ${project.memory.lastCheckpoint ?? 'Nenhum'}`,
      });
    } else if (lower === 'export') {
      exportProjectAsZip(project);
      nextLines.push({
        id: `out-${Date.now()}`,
        type: 'info',
        text: 'Download do pacote ZIP iniciado.',
      });
    } else {
      nextLines.push({
        id: `warn-${Date.now()}`,
        type: 'warn',
        text: `Comando externo "${cmd}" não executado: NURA Local Bridge está desconectado (Bridge desconectado). O sistema não simula acesso ao computador, execução de comandos ou Codex CLI.`,
      });
    }

    setTerminalLines((prev) => [...prev, ...nextLines].slice(-120));
  };

  const handleTerminalKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp' && commandHistory.length > 0) {
      e.preventDefault();
      const nextIdx = Math.min(commandHistory.length - 1, historyCursor + 1);
      setHistoryCursor(nextIdx);
      setTerminalInput(commandHistory[nextIdx]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyCursor <= 0) {
        setHistoryCursor(-1);
        setTerminalInput('');
      } else {
        const nextIdx = historyCursor - 1;
        setHistoryCursor(nextIdx);
        setTerminalInput(commandHistory[nextIdx]);
      }
    }
  };

  const sourceFiles = project.files.filter((f) => !f.isControlDoc);
  const controlFiles = project.files.filter((f) => f.isControlDoc);

  return (
    <div className="h-[calc(100vh-5.5rem)] min-h-[620px] flex flex-col rounded-xl border border-[#1F2633] bg-[#0B0E14] overflow-hidden">
      {/* Top IDE Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[#1F2633] bg-[#0F131A]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCenterMode('editor')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              centerMode === 'editor' ? 'bg-sky-500/15 text-sky-300' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileCode2 className="h-3.5 w-3.5" />
            Editor
          </button>
          <button
            type="button"
            onClick={() => setCenterMode('diff')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              centerMode === 'diff' ? 'bg-sky-500/15 text-sky-300' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <GitCompare className="h-3.5 w-3.5" />
            Diferenças
          </button>
          <button
            type="button"
            onClick={() => setCenterMode('preview')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              centerMode === 'preview' ? 'bg-sky-500/15 text-sky-300' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            Pré-visualização
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onCreateSnapshot(project.id, `Snapshot manual (${new Date().toLocaleTimeString('pt-BR')})`)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#263042] px-2.5 py-1.5 text-xs text-slate-300 hover:bg-[#171F2C] whitespace-nowrap"
          >
            <Camera className="h-3.5 w-3.5 text-sky-400" />
            Criar Snapshot
          </button>
          <button
            type="button"
            disabled={!activeFile || !isDirty || saving}
            onClick={handleSaveCurrent}
            className="inline-flex items-center gap-1.5 rounded-md bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-40 whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </div>

      {/* Main Split: Explorer + Editor/Diff/Preview */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0">
        {/* Left Sidebar */}
        <aside className="w-full md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-[#1F2633] bg-[#0D1117] flex flex-col max-h-56 md:max-h-none">
          <div className="flex border-b border-[#1F2633]">
            <button
              type="button"
              onClick={() => setLeftTab('arquivos')}
              className={`flex-1 py-2 text-[11px] font-medium ${
                leftTab === 'arquivos' ? 'text-sky-300 border-b-2 border-sky-400' : 'text-slate-400'
              }`}
            >
              Arquivos
            </button>
            <button
              type="button"
              onClick={() => setLeftTab('pesquisa')}
              className={`flex-1 py-2 text-[11px] font-medium ${
                leftTab === 'pesquisa' ? 'text-sky-300 border-b-2 border-sky-400' : 'text-slate-400'
              }`}
            >
              Pesquisa
            </button>
            <button
              type="button"
              onClick={() => setLeftTab('snapshots')}
              className={`flex-1 py-2 text-[11px] font-medium ${
                leftTab === 'snapshots' ? 'text-sky-300 border-b-2 border-sky-400' : 'text-slate-400'
              }`}
            >
              Snapshots
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
            {leftTab === 'arquivos' && (
              <>
                <div className="flex items-center justify-between px-1">
                  <span className="text-[11px] font-medium text-slate-400">Código do Projeto</span>
                  <button
                    type="button"
                    onClick={() => setNewFileOpen((v) => !v)}
                    aria-label="Criar novo arquivo"
                    className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-[#192230] hover:text-sky-300"
                  >
                    <FilePlus className="h-3.5 w-3.5" />
                  </button>
                </div>

                {newFileOpen && (
                  <form onSubmit={handleCreateFile} className="space-y-1.5 px-1">
                    <input
                      type="text"
                      value={newFilePath}
                      onChange={(e) => setNewFilePath(e.target.value)}
                      placeholder="ex.: src/utils.ts"
                      className="w-full rounded border border-[#283244] bg-[#090B10] px-2 py-1 font-mono text-xs text-slate-100"
                    />
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setNewFileOpen(false)}
                        className="px-2 py-0.5 text-[11px] text-slate-400"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        className="rounded bg-sky-500 px-2 py-0.5 text-[11px] font-semibold text-slate-950"
                      >
                        Criar
                      </button>
                    </div>
                  </form>
                )}

                <ul className="space-y-0.5">
                  {sourceFiles.map((file) => {
                    const isActive = activeFilePath === file.path;
                    return (
                      <li key={file.path} className="group flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openFile(file.path)}
                          className={`flex-1 text-left truncate rounded px-2 py-1.5 font-mono text-xs transition-colors ${
                            isActive
                              ? 'bg-sky-500/15 text-sky-300'
                              : 'text-slate-300 hover:bg-[#161D2A]'
                          }`}
                        >
                          {file.path}
                        </button>
                        <button
                          type="button"
                          aria-label={`Excluir ${file.path}`}
                          onClick={() => setFileToDelete(file.path)}
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-slate-500 hover:text-red-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </li>
                    );
                  })}
                </ul>

                <div className="pt-2 border-t border-[#1D2431]">
                  <span className="block px-1 mb-1.5 text-[11px] font-medium text-slate-500">
                    Controle NURA (.md)
                  </span>
                  <ul className="space-y-0.5">
                    {controlFiles.map((file) => (
                      <li key={file.path}>
                        <button
                          type="button"
                          onClick={() => openFile(file.path)}
                          className={`w-full text-left truncate rounded px-2 py-1.5 font-mono text-xs transition-colors ${
                            activeFilePath === file.path
                              ? 'bg-sky-500/15 text-sky-300'
                              : 'text-slate-400 hover:bg-[#161D2A] hover:text-slate-200'
                          }`}
                        >
                          {file.path}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            )}

            {leftTab === 'pesquisa' && (
              <div className="space-y-2.5">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-slate-500 absolute left-2.5 top-2.5" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar no código..."
                    aria-label="Pesquisar arquivos e códigos"
                    className="w-full rounded-lg border border-[#252E3D] bg-[#090B10] pl-8 pr-2.5 py-1.5 text-xs text-slate-100"
                  />
                </div>
                {searchQuery.trim() && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {searchResults.length} resultado(s)
                    </p>
                    {searchResults.map((hit, idx) => (
                      <button
                        key={`${hit.path}-${hit.line}-${idx}`}
                        type="button"
                        onClick={() => openFile(hit.path)}
                        className="w-full text-left rounded border border-[#1E2532] bg-[#0A0D13] p-2 hover:border-sky-500/40"
                      >
                        <div className="font-mono text-[11px] text-sky-300 truncate">
                          {hit.path}:{hit.line}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-400 truncate">
                          {hit.text}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {leftTab === 'snapshots' && (
              <div className="space-y-2">
                {projectSnapshots.length === 0 ? (
                  <p className="text-xs text-slate-500 p-2">Nenhum snapshot registrado.</p>
                ) : (
                  projectSnapshots.map((snap) => (
                    <div
                      key={snap.id}
                      className={`rounded-lg border p-2.5 space-y-2 ${
                        selectedSnapshotId === snap.id
                          ? 'border-sky-500/40 bg-[#121925]'
                          : 'border-[#1E2532] bg-[#0A0D13]'
                      }`}
                    >
                      <div className="text-xs font-medium text-slate-200">{snap.label}</div>
                      <div className="font-mono text-[10px] text-slate-500">
                        {new Date(snap.createdAt).toLocaleString('pt-BR')} · {snap.author}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSnapshotId(snap.id);
                            setCenterMode('diff');
                          }}
                          className="rounded border border-[#283244] px-2 py-1 text-[11px] text-sky-300 hover:bg-[#17202E]"
                        >
                          Ver Diff
                        </button>
                        <button
                          type="button"
                          onClick={() => onRestoreSnapshot(project.id, snap.id)}
                          className="inline-flex items-center gap-1 rounded border border-amber-500/35 px-2 py-1 text-[11px] text-amber-300 hover:bg-amber-500/10"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Reverter
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </aside>

        {/* Center Editor / Diff / Preview */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          {/* Open File Tabs */}
          <div className="flex items-center overflow-x-auto border-b border-[#1F2633] bg-[#0D1117]">
            {openTabs.map((tabPath) => {
              const isCurrent = tabPath === activeFilePath;
              const tabDirty =
                drafts[tabPath] !== undefined &&
                drafts[tabPath] !== project.files.find((f) => f.path === tabPath)?.content;
              return (
                <div
                  key={tabPath}
                  className={`flex items-center gap-1.5 border-r border-[#1D2431] px-3 py-2 text-xs font-mono whitespace-nowrap ${
                    isCurrent ? 'bg-[#0B0E14] text-sky-300' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <button type="button" onClick={() => setActiveFilePath(tabPath)}>
                    {tabPath}
                    {tabDirty ? ' *' : ''}
                  </button>
                  <button
                    type="button"
                    aria-label={`Fechar aba ${tabPath}`}
                    onClick={() => closeTab(tabPath)}
                    className="text-slate-500 hover:text-slate-200"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex-1 min-h-0 bg-[#0B0E14]">
            {centerMode === 'editor' && activeFile && (
              <Editor
                height="100%"
                theme="nura-dark"
                beforeMount={defineNuraTheme}
                path={activeFile.path}
                language={activeFile.language}
                value={activeContent}
                onChange={(val) => {
                  if (val !== undefined) {
                    setDrafts((prev) => ({ ...prev, [activeFile.path]: val }));
                  }
                }}
                options={{
                  minimap: { enabled: false },
                  fontSize: 13,
                  fontFamily: '"JetBrains Mono", monospace',
                  scrollBeyondLastLine: false,
                  automaticLayout: true,
                  tabSize: 2,
                  padding: { top: 12 },
                }}
              />
            )}

            {centerMode === 'diff' && activeFile && (
              <div className="h-full flex flex-col">
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[#1D2431] bg-[#0F131A] text-xs text-slate-400">
                  <span>
                    Comparando <strong className="text-slate-200">{activeFile.path}</strong> contra snapshot:
                  </span>
                  <select
                    aria-label="Selecionar snapshot para comparação"
                    value={selectedSnapshot?.id ?? ''}
                    onChange={(e) => setSelectedSnapshotId(e.target.value)}
                    className="rounded border border-[#283244] bg-[#090B10] px-2 py-1 text-xs text-slate-200"
                  >
                    {projectSnapshots.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} ({new Date(s.createdAt).toLocaleTimeString('pt-BR')})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex-1 min-h-0">
                  <DiffEditor
                    height="100%"
                    theme="nura-dark"
                    beforeMount={defineNuraTheme}
                    language={activeFile.language}
                    original={snapshotOriginalContent}
                    modified={activeContent}
                    options={{
                      readOnly: true,
                      minimap: { enabled: false },
                      fontSize: 13,
                      fontFamily: '"JetBrains Mono", monospace',
                      automaticLayout: true,
                    }}
                  />
                </div>
              </div>
            )}

            {centerMode === 'preview' && (
              <iframe
                title={`Pré-visualização de ${project.name}`}
                sandbox="allow-scripts"
                srcDoc={previewHtml}
                className="h-full w-full bg-white border-0"
              />
            )}
          </div>
        </div>
      </div>

      {/* Bottom Drawer: Integrated Terminal + Agent Activity Console */}
      <div className="h-48 shrink-0 border-t border-[#1F2633] bg-[#090B10] flex flex-col">
        <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#1D2431] bg-[#0D1117]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setBottomTab('terminal')}
              className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded ${
                bottomTab === 'terminal' ? 'bg-[#171F2E] text-sky-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Terminal className="h-3.5 w-3.5" />
              Terminal Integrado
            </button>
            <button
              type="button"
              onClick={() => setBottomTab('console')}
              className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded ${
                bottomTab === 'console' ? 'bg-[#171F2E] text-sky-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              Console de Agentes ({projectActivities.length})
            </button>
          </div>
          <div className="flex items-center gap-3">
            <span
              className={`text-[11px] font-medium ${
                systemStatus?.localBridge?.connected ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {systemStatus?.localBridge?.statusLabel ?? 'Bridge desconectado'}
            </span>
            <button
              type="button"
              disabled={testingBridge}
              onClick={handleTerminalBridgeTest}
              className="rounded border border-[#283244] px-2 py-0.5 text-[11px] text-sky-300 hover:bg-[#171F2E] disabled:opacity-50 whitespace-nowrap"
            >
              {testingBridge ? 'Testando...' : 'Testar Conexão'}
            </button>
          </div>
        </div>

        {bottomTab === 'terminal' ? (
          <div className="flex-1 flex flex-col min-h-0">
            <div ref={terminalScrollRef} className="flex-1 overflow-y-auto px-3.5 py-2 font-mono text-xs space-y-1">
              {terminalLines.map((line) => (
                <div
                  key={line.id}
                  className={`whitespace-pre-wrap ${
                    line.type === 'cmd'
                      ? 'text-sky-300'
                      : line.type === 'warn'
                        ? 'text-amber-300'
                        : line.type === 'info'
                          ? 'text-slate-400'
                          : 'text-slate-200'
                  }`}
                >
                  {line.text}
                </div>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runTerminalCommand(terminalInput);
                setTerminalInput('');
              }}
              className="flex items-center gap-2 border-t border-[#1A212E] px-3 py-1.5"
            >
              <span className="font-mono text-xs text-sky-400 shrink-0">nura$</span>
              <label htmlFor="ide-terminal-input" className="sr-only">
                Comando do terminal integrado
              </label>
              <input
                id="ide-terminal-input"
                type="text"
                value={terminalInput}
                onChange={(e) => setTerminalInput(e.target.value)}
                onKeyDown={handleTerminalKeyDown}
                placeholder='Digite "help", "status", "files", "missions" ou "export"...'
                className="flex-1 bg-transparent font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none"
              />
            </form>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-3.5 py-2 font-mono text-xs space-y-1.5">
            {projectActivities.length === 0 ? (
              <p className="text-slate-500">Nenhuma atividade de agente registrada neste projeto ainda.</p>
            ) : (
              projectActivities.slice(0, 40).map((act) => (
                <div key={act.id} className="text-slate-300">
                  <span className="text-slate-500">
                    [{new Date(act.createdAt).toLocaleTimeString('pt-BR')}]
                  </span>{' '}
                  <span className="text-sky-400">[{act.agentId}]</span> {act.action} —{' '}
                  <span className="text-slate-400">{act.details}</span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Explicit Delete Confirmation Dialog (Prevents accidental deletions) */}
      {fileToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-file-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-[#283244] bg-[#0F131A] p-5 space-y-4">
            <h3 id="confirm-delete-file-title" className="font-display text-base font-semibold text-slate-100">
              Confirmar Exclusão de Arquivo
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Deseja excluir <span className="font-mono text-red-300">{fileToDelete}</span>? Um snapshot de backup será criado automaticamente antes da remoção.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFileToDelete(null)}
                className="rounded-lg border border-[#283244] px-3.5 py-2 text-xs text-slate-300"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="rounded-lg bg-red-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-400"
              >
                Excluir Arquivo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
