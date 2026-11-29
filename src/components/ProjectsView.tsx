import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Archive,
  ArchiveRestore,
  Code2,
  Download,
  FileText,
  FolderPlus,
  PackageOpen,
  Pencil,
  Upload,
} from 'lucide-react';
import type { NuraState, Project } from '../types/nura';
import { CONTROL_DOC_PATHS, computeProjectProgress } from '../lib/nuraCore';
import { downloadTextFile, exportProjectAsZip } from '../services/api';

interface ProjectsViewProps {
  state: NuraState;
  onNewProject: () => void;
  onImportProject: (payload: {
    name: string;
    description: string;
    languages: string[];
    objectives: string[];
    githubRepo: string;
    version: string;
    files: Array<{ path: string; content: string }>;
  }) => Promise<void>;
  onSelectProject: (projectId: string) => Promise<void>;
  onUpdateProject: (
    projectId: string,
    payload: Partial<Pick<Project, 'name' | 'description' | 'languages' | 'objectives' | 'githubRepo' | 'version' | 'archived'>>
  ) => Promise<void>;
  onOpenFileInIde: (projectId: string, filePath: string) => void;
}

export function ProjectsView({
  state,
  onNewProject,
  onImportProject,
  onSelectProject,
  onUpdateProject,
  onOpenFileInIde,
}: ProjectsViewProps) {
  const [filter, setFilter] = useState<'ativos' | 'arquivados'>('ativos');
  const [selectedId, setSelectedId] = useState<string>(state.activeProjectId);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editLangs, setEditLangs] = useState('');
  const [editRepo, setEditRepo] = useState('');
  const [editVersion, setEditVersion] = useState('');
  const [editObjectives, setEditObjectives] = useState('');
  const [previewDocPath, setPreviewDocPath] = useState<string>('CONTEXTO_PROJETO.md');
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const visibleProjects = state.projects.filter((p) => (filter === 'ativos' ? !p.archived : p.archived));
  const selectedProject =
    state.projects.find((p) => p.id === selectedId) ??
    visibleProjects[0] ??
    state.projects[0];

  const startEdit = (proj: Project) => {
    setEditName(proj.name);
    setEditDesc(proj.description);
    setEditLangs(proj.languages.join(', '));
    setEditRepo(proj.githubRepo);
    setEditVersion(proj.version);
    setEditObjectives(proj.objectives.join('\n'));
    setEditing(true);
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedProject) return;
    await onUpdateProject(selectedProject.id, {
      name: editName.trim(),
      description: editDesc.trim(),
      languages: editLangs
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      githubRepo: editRepo.trim(),
      version: editVersion.trim() || '0.1.0',
      objectives: editObjectives
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    });
    setEditing(false);
  };

  const handleImportFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setImportFeedback(null);

    try {
      const filesArray = Array.from(fileList);
      if (filesArray.length === 1 && filesArray[0].name.endsWith('.json')) {
        const text = await filesArray[0].text();
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed.name === 'string' && Array.isArray(parsed.files)) {
          await onImportProject({
            name: parsed.name,
            description: parsed.description || 'Projeto importado via JSON NURA DEV.',
            languages: Array.isArray(parsed.languages) ? parsed.languages : ['TypeScript'],
            objectives: Array.isArray(parsed.objectives) ? parsed.objectives : [],
            githubRepo: typeof parsed.githubRepo === 'string' ? parsed.githubRepo : '',
            version: typeof parsed.version === 'string' ? parsed.version : '0.1.0',
            files: parsed.files,
          });
          setImportFeedback(`Projeto "${parsed.name}" importado com sucesso.`);
          e.target.value = '';
          return;
        }
      }

      const importedFiles: Array<{ path: string; content: string }> = [];
      for (const f of filesArray.slice(0, 30)) {
        const content = await f.text();
        const cleanPath = (f.webkitRelativePath || f.name).replace(/^\/+/, '');
        importedFiles.push({ path: cleanPath, content });
      }
      const inferredName = filesArray[0].name.replace(/\.[^.]+$/, '') || 'Projeto Importado';
      await onImportProject({
        name: `Importado: ${inferredName}`,
        description: `Projeto importado manualmente (${importedFiles.length} arquivo(s)).`,
        languages: ['TypeScript'],
        objectives: ['Analisar arquitetura dos arquivos importados'],
        githubRepo: '',
        version: '0.1.0',
        files: importedFiles,
      });
      setImportFeedback(`${importedFiles.length} arquivo(s) importado(s) em um novo projeto isolado.`);
    } catch (err) {
      setImportFeedback(err instanceof Error ? `Falha ao importar: ${err.message}` : 'Falha ao importar arquivos.');
    } finally {
      e.target.value = '';
    }
  };

  const projectMissions = selectedProject
    ? state.missions.filter((m) => m.projectId === selectedProject.id)
    : [];
  const progressPct = computeProjectProgress(projectMissions);
  const previewDoc = selectedProject?.files.find((f) => f.path === previewDocPath);

  return (
    <div className="mx-auto max-w-[1360px] space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-[#1F2633]">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-100">
            Gerenciamento de Projetos
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Cada projeto mantém memória independente, histórico isolado e os 6 documentos de controle sincronizados.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            onChange={handleImportFiles}
            className="hidden"
            aria-label="Selecionar arquivos para importar projeto"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-[#283244] bg-[#131823] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#1A2130] whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5 text-sky-400" />
            Importar Arquivos / JSON
          </button>
          <button
            type="button"
            onClick={onNewProject}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 whitespace-nowrap"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            Novo Projeto
          </button>
        </div>
      </div>

      {importFeedback && (
        <div role="status" className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-200">
          {importFeedback}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Project List */}
        <section className="lg:col-span-4 rounded-xl border border-[#1F2633] bg-[#0F131A] p-4 space-y-4">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#090B10] border border-[#1D2431]">
            <button
              type="button"
              onClick={() => setFilter('ativos')}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                filter === 'ativos'
                  ? 'bg-[#171F2E] text-sky-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Ativos ({state.projects.filter((p) => !p.archived).length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('arquivados')}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                filter === 'arquivados'
                  ? 'bg-[#171F2E] text-sky-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Arquivados ({state.projects.filter((p) => p.archived).length})
            </button>
          </div>

          {visibleProjects.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              Nenhum projeto {filter === 'ativos' ? 'ativo' : 'arquivado'}.
            </p>
          ) : (
            <div className="space-y-2">
              {visibleProjects.map((proj) => {
                const isSelected = selectedProject?.id === proj.id;
                const isCurrent = state.activeProjectId === proj.id;
                const countMissions = state.missions.filter((m) => m.projectId === proj.id).length;

                return (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(proj.id);
                      setEditing(false);
                    }}
                    className={`w-full text-left rounded-lg border p-3.5 transition-colors ${
                      isSelected
                        ? 'border-sky-500/50 bg-[#141B27]'
                        : 'border-[#1E2532] bg-[#0C1017] hover:border-[#2C3648]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-semibold text-slate-100 truncate">
                        {proj.name}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400 shrink-0">
                        v{proj.version}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400 line-clamp-2">
                      {proj.description || 'Sem descrição cadastrada.'}
                    </p>
                    <div className="mt-2.5 flex items-center gap-2 text-[11px] text-slate-500">
                      <span>{isCurrent ? 'Em foco' : proj.archived ? 'Arquivado' : 'Disponível'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{proj.files.length} arquivos</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{countMissions} missões</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Project Inspector */}
        {selectedProject && (
          <div className="lg:col-span-8 space-y-6">
            <section className="rounded-xl border border-[#1F2633] bg-[#0F131A] p-6 space-y-5">
              {!editing ? (
                <>
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2.5">
                        <h2 className="font-display text-xl font-bold text-slate-100">
                          {selectedProject.name}
                        </h2>
                        <span className="font-mono text-xs text-sky-400">v{selectedProject.version}</span>
                      </div>
                      <p className="text-sm text-slate-400 leading-relaxed">
                        {selectedProject.description || 'Sem descrição.'}
                      </p>
                      <div className="pt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>{selectedProject.languages.join(' · ')}</span>
                        {selectedProject.githubRepo && (
                          <>
                            <span aria-hidden="true">/</span>
                            <span className="font-mono text-slate-400 truncate max-w-xs">
                              {selectedProject.githubRepo}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {state.activeProjectId !== selectedProject.id && !selectedProject.archived && (
                        <button
                          type="button"
                          onClick={() => onSelectProject(selectedProject.id)}
                          className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 whitespace-nowrap"
                        >
                          Definir como Ativo
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => startEdit(selectedProject)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#283244] px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-[#171E2A] whitespace-nowrap"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => exportProjectAsZip(selectedProject)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#283244] px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-[#171E2A] whitespace-nowrap"
                      >
                        <PackageOpen className="h-3.5 w-3.5 text-sky-400" />
                        Exportar ZIP
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateProject(selectedProject.id, { archived: !selectedProject.archived })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#283244] px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-[#171E2A] whitespace-nowrap"
                      >
                        {selectedProject.archived ? (
                          <>
                            <ArchiveRestore className="h-3.5 w-3.5 text-emerald-400" />
                            Desarquivar
                          </>
                        ) : (
                          <>
                            <Archive className="h-3.5 w-3.5 text-amber-400" />
                            Arquivar
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#1D2431]">
                    <div>
                      <p className="text-[11px] text-slate-500">Progresso Real</p>
                      <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-sky-400">
                        {progressPct}%
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">Arquivos</p>
                      <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-100">
                        {selectedProject.files.length}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">Decisões Técnicas</p>
                      <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-100">
                        {selectedProject.memory.decisions.length}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">Tokens no Projeto</p>
                      <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-cyan-300">
                        {selectedProject.tokensUsed.toLocaleString('pt-BR')}
                      </p>
                    </div>
                  </div>

                  {/* Independent Memory */}
                  <div className="pt-4 border-t border-[#1D2431] space-y-3">
                    <h3 className="font-display text-sm font-semibold text-slate-100">
                      Memória Independente e Continuidade
                    </h3>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {selectedProject.memory.contextSummary}
                    </p>
                    {selectedProject.memory.lastCheckpoint && (
                      <p className="text-xs text-sky-300">
                        Último checkpoint: {selectedProject.memory.lastCheckpoint}
                      </p>
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                      <div>
                        <p className="text-xs font-medium text-slate-400 mb-1.5">Objetivos</p>
                        <ul className="space-y-1 text-xs text-slate-300 list-disc list-inside">
                          {selectedProject.objectives.length > 0 ? (
                            selectedProject.objectives.map((o, idx) => <li key={idx}>{o}</li>)
                          ) : (
                            <li className="text-slate-500">Nenhum objetivo cadastrado.</li>
                          )}
                        </ul>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-slate-400 mb-1.5">Pendências</p>
                        <ul className="space-y-1 text-xs text-slate-300 list-disc list-inside">
                          {selectedProject.memory.pendingItems.length > 0 ? (
                            selectedProject.memory.pendingItems.map((p, idx) => <li key={idx}>{p}</li>)
                          ) : (
                            <li className="text-slate-500">Sem pendências registradas.</li>
                          )}
                        </ul>
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <form onSubmit={handleSaveEdit} className="space-y-4">
                  <h3 className="font-display text-base font-semibold text-slate-100">
                    Editar Projeto
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="edit-proj-name" className="block text-xs text-slate-300 mb-1">
                        Nome
                      </label>
                      <input
                        id="edit-proj-name"
                        required
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full rounded-lg border border-[#252E3D] bg-[#090B10] px-3 py-2 text-sm text-slate-100"
                      />
                    </div>
                    <div>
                      <label htmlFor="edit-proj-ver" className="block text-xs text-slate-300 mb-1">
                        Versão
                      </label>
                      <input
                        id="edit-proj-ver"
                        value={editVersion}
                        onChange={(e) => setEditVersion(e.target.value)}
                        className="w-full rounded-lg border border-[#252E3D] bg-[#090B10] px-3 py-2 font-mono text-sm text-slate-100"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="edit-proj-desc" className="block text-xs text-slate-300 mb-1">
                      Descrição
                    </label>
                    <textarea
                      id="edit-proj-desc"
                      rows={2}
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                      className="w-full rounded-lg border border-[#252E3D] bg-[#090B10] px-3 py-2 text-sm text-slate-100"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="edit-proj-langs" className="block text-xs text-slate-300 mb-1">
                        Linguagens
                      </label>
                      <input
                        id="edit-proj-langs"
                        value={editLangs}
                        onChange={(e) => setEditLangs(e.target.value)}
                        className="w-full rounded-lg border border-[#252E3D] bg-[#090B10] px-3 py-2 text-sm text-slate-100"
                      />
                    </div>
                    <div>
                      <label htmlFor="edit-proj-repo" className="block text-xs text-slate-300 mb-1">
                        Repositório GitHub
                      </label>
                      <input
                        id="edit-proj-repo"
                        value={editRepo}
                        onChange={(e) => setEditRepo(e.target.value)}
                        className="w-full rounded-lg border border-[#252E3D] bg-[#090B10] px-3 py-2 text-sm text-slate-100"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="edit-proj-obj" className="block text-xs text-slate-300 mb-1">
                      Objetivos (um por linha)
                    </label>
                    <textarea
                      id="edit-proj-obj"
                      rows={3}
                      value={editObjectives}
                      onChange={(e) => setEditObjectives(e.target.value)}
                      className="w-full rounded-lg border border-[#252E3D] bg-[#090B10] px-3 py-2 text-sm text-slate-100"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="rounded-lg border border-[#283244] px-4 py-2 text-xs text-slate-300"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950"
                    >
                      Salvar Alterações
                    </button>
                  </div>
                </form>
              )}
            </section>

            {/* 6 Control Files Panel */}
            <section className="rounded-xl border border-[#1F2633] bg-[#0F131A] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-100">
                    Arquivos de Controle do Projeto
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Gerados e atualizados automaticamente para recuperação de contexto e auditoria.
                  </p>
                </div>
                {previewDoc && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenFileInIde(selectedProject.id, previewDoc.path)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#283244] px-3 py-1.5 text-xs text-slate-300 hover:bg-[#171E2A] whitespace-nowrap"
                    >
                      <Code2 className="h-3.5 w-3.5 text-sky-400" />
                      Abrir no Editor
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadTextFile(previewDoc.path, previewDoc.content)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#283244] px-3 py-1.5 text-xs text-slate-300 hover:bg-[#171E2A] whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5 text-sky-400" />
                      Exportar {previewDoc.path}
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5 border-b border-[#1D2431] pb-3">
                {CONTROL_DOC_PATHS.map((docPath) => (
                  <button
                    key={docPath}
                    type="button"
                    onClick={() => setPreviewDocPath(docPath)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-mono text-xs transition-colors whitespace-nowrap ${
                      previewDocPath === docPath
                        ? 'bg-sky-500/15 text-sky-300 border border-sky-500/40'
                        : 'text-slate-400 border border-transparent hover:bg-[#161D2A] hover:text-slate-200'
                    }`}
                  >
                    <FileText className="h-3 w-3" />
                    {docPath}
                  </button>
                ))}
              </div>

              <pre className="max-h-72 overflow-auto rounded-lg border border-[#1E2634] bg-[#090B10] p-4 font-mono text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">
                {previewDoc?.content ?? 'Documento não encontrado.'}
              </pre>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
