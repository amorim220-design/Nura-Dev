import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { OperationMode, Project } from '../types/nura';

interface NewMissionModalProps {
  open: boolean;
  onClose: () => void;
  activeProject: Project | undefined;
  operationMode: OperationMode;
  onSubmit: (data: { title: string; objective: string }) => Promise<void>;
}

const MODE_LABELS: Record<OperationMode, string> = {
  economico: 'Econômico',
  equilibrado: 'Equilibrado',
  avancado: 'Avançado',
  autonomo: 'Autônomo',
  manual: 'Manual (exige aprovação)',
};

export function NewMissionModal({
  open,
  onClose,
  activeProject,
  operationMode,
  onSubmit,
}: NewMissionModalProps) {
  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!objective.trim()) {
      setError('Descreva o objetivo técnico da missão.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({ title: title.trim(), objective: objective.trim() });
      setTitle('');
      setObjective('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao iniciar missão.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-new-mission-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="w-full max-w-lg rounded-xl border border-[#252E3D] bg-[#0F131A] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#1F2633] px-6 py-4">
          <h2 id="modal-new-mission-title" className="font-display text-base font-semibold text-slate-100">
            Iniciar Nova Missão
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de nova missão"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-[#18202C] hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>Projeto: <strong className="text-slate-200">{activeProject?.name ?? 'Nenhum'}</strong></span>
            <span aria-hidden="true">·</span>
            <span>Modo: <strong className="text-sky-300">{MODE_LABELS[operationMode]}</strong></span>
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="mission-title" className="block text-xs font-medium text-slate-300 mb-1.5">
              Título da Missão (opcional)
            </label>
            <input
              id="mission-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: Criar calculadora financeira em TypeScript e HTML"
              className="w-full rounded-lg border border-[#252E3D] bg-[#090B10] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="mission-objective" className="block text-xs font-medium text-slate-300 mb-1.5">
              Objetivo Detalhado *
            </label>
            <textarea
              id="mission-objective"
              required
              rows={4}
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              placeholder="Descreva o que os agentes Coordenador, Desenvolvedor e Auditor devem projetar, codificar e validar."
              className="w-full rounded-lg border border-[#252E3D] bg-[#090B10] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <p className="text-xs text-slate-400 leading-relaxed">
            Fluxo V0.1 real: Coordenador planeja e divide tarefas → Desenvolvedor escreve código com snapshot automático → Auditor revisa segurança e lógica → Documentador atualiza os 6 arquivos de controle.
          </p>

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
              disabled={submitting || !activeProject}
              className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {submitting ? 'Orquestrando com Gemini...' : 'Executar Missão'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
