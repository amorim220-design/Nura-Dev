import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';

interface NewProjectModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (data: {
    name: string;
    description: string;
    languages: string[];
    objectives: string[];
    githubRepo: string;
    version: string;
  }) => Promise<void>;
}

export function NewProjectModal({ open, onClose, onSubmit }: NewProjectModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [languagesInput, setLanguagesInput] = useState('TypeScript, React, Node.js');
  const [objectivesInput, setObjectivesInput] = useState('');
  const [githubRepo, setGithubRepo] = useState('');
  const [version, setVersion] = useState('0.1.0');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Informe o nome do projeto.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const languages = languagesInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const objectives = objectivesInput
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      await onSubmit({
        name: name.trim(),
        description: description.trim(),
        languages: languages.length > 0 ? languages : ['TypeScript'],
        objectives,
        githubRepo: githubRepo.trim(),
        version: version.trim() || '0.1.0',
      });
      setName('');
      setDescription('');
      setObjectivesInput('');
      setGithubRepo('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar projeto.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-new-project-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="w-full max-w-lg rounded-xl border border-[#252E3D] bg-[#0F131A] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#1F2633] px-6 py-4">
          <h2 id="modal-new-project-title" className="font-display text-base font-semibold text-slate-100">
            Criar Novo Projeto
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de novo projeto"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-[#18202C] hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="proj-name" className="block text-xs font-medium text-slate-300 mb-1.5">
              Nome do Projeto *
            </label>
            <input
              id="proj-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Plataforma de Pagamentos Pix"
              className="w-full rounded-lg border border-[#252E3D] bg-[#090B10] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="proj-desc" className="block text-xs font-medium text-slate-300 mb-1.5">
              Descrição
            </label>
            <textarea
              id="proj-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Descreva o escopo técnico e o propósito da aplicação."
              className="w-full rounded-lg border border-[#252E3D] bg-[#090B10] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="proj-langs" className="block text-xs font-medium text-slate-300 mb-1.5">
                Linguagens (separadas por vírgula)
              </label>
              <input
                id="proj-langs"
                type="text"
                value={languagesInput}
                onChange={(e) => setLanguagesInput(e.target.value)}
                className="w-full rounded-lg border border-[#252E3D] bg-[#090B10] px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="proj-version" className="block text-xs font-medium text-slate-300 mb-1.5">
                Versão Inicial
              </label>
              <input
                id="proj-version"
                type="text"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                className="w-full rounded-lg border border-[#252E3D] bg-[#090B10] px-3 py-2 font-mono text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="proj-repo" className="block text-xs font-medium text-slate-300 mb-1.5">
              Repositório GitHub (opcional)
            </label>
            <input
              id="proj-repo"
              type="url"
              value={githubRepo}
              onChange={(e) => setGithubRepo(e.target.value)}
              placeholder="https://github.com/organizacao/repositorio"
              className="w-full rounded-lg border border-[#252E3D] bg-[#090B10] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="proj-objectives" className="block text-xs font-medium text-slate-300 mb-1.5">
              Objetivos Principais (um por linha)
            </label>
            <textarea
              id="proj-objectives"
              rows={3}
              value={objectivesInput}
              onChange={(e) => setObjectivesInput(e.target.value)}
              placeholder={"Implementar API REST autenticada\nCriar interface responsiva"}
              className="w-full rounded-lg border border-[#252E3D] bg-[#090B10] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#1F2633]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#252E3D] px-4 py-2 text-xs font-medium text-slate-300 hover:bg-[#171E29] transition-colors whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {submitting ? 'Criando...' : 'Criar Projeto'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
