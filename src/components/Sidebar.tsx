import {
  Bot,
  ChevronLeft,
  ChevronRight,
  Code2,
  FolderKanban,
  GitBranch,
  LayoutDashboard,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { Project } from '../types/nura';
import { NuraLogo } from './NuraLogo';

export type NavSection = 'dashboard' | 'projetos' | 'agentes' | 'missoes' | 'ide' | 'configuracoes';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  projects: Project[];
  activeProjectId: string;
  onSelectProject: (projectId: string) => void;
  pendingApprovalCount: number;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'projetos', label: 'Projetos', icon: FolderKanban },
  { id: 'agentes', label: 'Agentes', icon: Bot },
  { id: 'missoes', label: 'Missões', icon: GitBranch },
  { id: 'ide', label: 'Ambiente Dev', icon: Code2 },
  { id: 'configuracoes', label: 'Configurações', icon: SlidersHorizontal },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  projects,
  activeProjectId,
  onSelectProject,
  pendingApprovalCount,
}: SidebarProps) {
  const activeProjects = projects.filter((p) => !p.archived);

  const renderContent = (isCompact: boolean) => (
    <div className="flex h-full flex-col bg-[#0D1117] border-r border-[#1F2633]">
      <div className="flex h-14 items-center justify-between px-4 border-b border-[#1F2633]">
        <NuraLogo compact={isCompact} />
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={isCompact ? 'Expandir menu lateral' : 'Recolher menu lateral'}
          className="hidden lg:inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-[#171E29] hover:text-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
        >
          {isCompact ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Fechar menu de navegação"
          className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-md text-slate-400 hover:bg-[#171E29] hover:text-slate-100"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav aria-label="Navegação principal" className="flex-1 overflow-y-auto px-2.5 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                onCloseMobile();
              }}
              title={isCompact ? item.label : undefined}
              aria-current={isActive ? 'page' : undefined}
              className={`group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                isActive
                  ? 'bg-sky-500/12 text-sky-300'
                  : 'text-slate-400 hover:bg-[#151B25] hover:text-slate-100'
              } ${isCompact ? 'justify-center px-2' : ''}`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-sky-400' : 'text-slate-400 group-hover:text-slate-200'}`} />
              {!isCompact && <span className="truncate">{item.label}</span>}
              {!isCompact && item.id === 'missoes' && pendingApprovalCount > 0 && (
                <span className="ml-auto font-mono text-xs tabular-nums text-amber-400">
                  {pendingApprovalCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {!isCompact && (
        <div className="border-t border-[#1F2633] p-4 space-y-2.5">
          <label htmlFor="sidebar-project-select" className="block text-xs font-medium text-slate-400">
            Projeto em foco
          </label>
          <select
            id="sidebar-project-select"
            value={activeProjectId}
            onChange={(e) => onSelectProject(e.target.value)}
            className="w-full rounded-lg border border-[#252E3D] bg-[#121720] px-2.5 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
          >
            {activeProjects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} (v{p.version})
              </option>
            ))}
          </select>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Uma inteligência. Uma equipe. Infinitas possibilidades.
          </p>
        </div>
      )}
    </div>
  );

  return (
    <>
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-200 ${
          collapsed ? 'w-[68px]' : 'w-[248px]'
        }`}
      >
        {renderContent(collapsed)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="Fechar menu lateral"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/70"
          />
          <aside className="relative z-10 w-[264px] max-w-[85vw] h-full">
            {renderContent(false)}
          </aside>
        </div>
      )}
    </>
  );
}
