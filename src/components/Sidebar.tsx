import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDashed,
  Clock,
  Eye,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  Loader2,
  RefreshCw,
  Settings as SettingsIcon,
  XCircle,
  Boxes,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '../api/client';
import type { Project, Run, RunStatus, Workspace } from '../api/types';
import { cn } from '../lib/utils';
import { baseUrl, useSettings } from '../settings';
import { ticketTarget, useStore } from '../store';

const ITEM = 'group flex h-9 select-none items-center gap-3 rounded-lg px-3 text-sm transition-colors';
const LABEL = 'select-none text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/70';
const rowColor = (active: boolean) =>
  active ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground';

function RunIcon({ run }: { run: Run }) {
  const c = 'h-3.5 w-3.5 shrink-0';
  const status: RunStatus = run.status;
  if (status === 'failed') return <XCircle className={cn(c, 'text-destructive')} />;
  if (status === 'running') return <Loader2 className={cn(c, 'animate-spin text-primary')} />;
  if (run.kind === 'pull_request') {
    if (status === 'in_review') return <Eye className={cn(c, 'text-amber-400')} />;
    if (status === 'merged') return <GitMerge className={cn(c, 'text-violet-400')} />;
    if (status === 'closed') return <GitPullRequestClosed className={cn(c, 'text-destructive')} />;
    return <GitPullRequest className={cn(c, 'text-emerald-400')} />;
  }
  switch (status) {
    case 'success':
      return <CheckCircle2 className={cn(c, 'text-emerald-400')} />;
    case 'in_review':
      return <Eye className={cn(c, 'text-amber-400')} />;
    case 'queued':
      return <Clock className={c} />;
    default:
      return <CircleDashed className={c} />;
  }
}

interface ProjectNode {
  project: Project;
  runs: Run[] | null; // null = could not be loaded
}
interface WorkspaceNode {
  ws: Workspace;
  projects: ProjectNode[];
}

function ProjectGroup({ wsName, node, defaultOpen }: { wsName: string; node: ProjectNode; defaultOpen: boolean }) {
  const { selectedId, openTarget } = useStore();
  const [expanded, setExpanded] = useState(defaultOpen);
  const { project, runs } = node;

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        onClick={() => setExpanded((e) => !e)}
        className={cn(ITEM, 'cursor-default', rowColor(false))}
      >
        <Boxes className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate">{project.name}</span>
        {expanded ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
      </div>

      {expanded && (
        <div className="ml-4 space-y-0.5 border-l border-border pl-2">
          {runs === null && <p className="px-3 py-1.5 text-xs text-destructive">Could not be loaded</p>}
          {runs?.map((run) => {
            const id = `run:${run.id}`;
            return (
              <div
                key={run.id}
                role="button"
                tabIndex={0}
                title={run.title}
                onClick={() => openTarget(ticketTarget(wsName, project.name, run))}
                className={cn('flex h-8 cursor-default select-none items-center gap-2 rounded-lg px-2 text-xs transition-colors', rowColor(selectedId === id))}
              >
                <RunIcon run={run} />
                <span className="min-w-0 flex-1 truncate">{run.title}</span>
                {run.number && <span className="shrink-0 opacity-60">#{run.number}</span>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function RefreshButton({ onClick }: { onClick: () => void }) {
  return (
    <button title="Refresh" onClick={onClick} className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground">
      <RefreshCw className="h-3 w-3" />
    </button>
  );
}

function Workspaces() {
  const settings = useSettings((s) => s.settings);
  const [data, setData] = useState<WorkspaceNode[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const configured = settings.server === 'cloud' || baseUrl(settings) !== '';

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    const client = createClient(settings);
    (async () => {
      const workspaces = await client.listWorkspaces();
      const nodes = await Promise.all(
        workspaces.map(async (ws): Promise<WorkspaceNode | null> => {
          let projects: Project[];
          try {
            projects = await client.listProjects(ws.id);
          } catch {
            return { ws, projects: [] };
          }
          const withRuns = await Promise.all(
            projects.map(async (project): Promise<ProjectNode> => {
              try {
                return { project, runs: await client.listReviews(project.id) };
              } catch {
                return { project, runs: null };
              }
            }),
          );
          // Hide projects without PRs and workspaces without projects.
          const visible = withRuns.filter((n) => n.runs === null || n.runs.length > 0);
          return visible.length > 0 ? { ws, projects: visible } : null;
        }),
      );
      return nodes.filter((n): n is WorkspaceNode => n !== null && n.projects.length > 0);
    })()
      .then((n) => !cancelled && setData(n))
      .catch((e) => !cancelled && setError(String(e)));
    return () => {
      cancelled = true;
    };
  }, [settings, tick]);

  if (!configured) return <p className="px-3 py-4 text-xs text-muted-foreground">Set the server in the settings.</p>;
  if (error) return <p className="px-3 py-4 text-xs text-destructive">Could not load workspaces: {error}</p>;
  if (!data) return <p className="px-3 py-4 text-xs text-muted-foreground">Loading workspaces…</p>;
  if (data.length === 0)
    return (
      <div className="flex items-center gap-2 px-3 py-4 text-xs text-muted-foreground">
        <span className="flex-1">Nothing in review</span>
        <RefreshButton onClick={refresh} />
      </div>
    );

  return (
    <>
      {data.map((node, wi) => (
        <section key={node.ws.id} className="pb-2">
          {/* The workspace name is the divider; a refresh sits on the first one. */}
          <div className="flex items-center gap-2 px-3 pb-1 pt-3">
            <p className={cn(LABEL, 'truncate')} title={node.ws.role}>
              {node.ws.name}
            </p>
            <span className="h-px flex-1 bg-border" />
            {wi === 0 && <RefreshButton onClick={refresh} />}
          </div>
          <div className="space-y-0.5">
            {node.projects.map((p, pi) => (
              <ProjectGroup key={`${p.project.id}-${tick}`} wsName={node.ws.name} node={p} defaultOpen={wi === 0 && pi === 0} />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

export function Sidebar() {
  const setDialogOpen = useSettings((s) => s.setDialogOpen);
  const settings = useSettings((s) => s.settings);
  const serverLabel = useMemo(() => (settings.server === 'cloud' ? 'novafactory.cloud' : baseUrl(settings) || 'Custom'), [settings]);

  return (
    <aside className="m-2.5 mr-0 flex w-64 shrink-0 flex-col overflow-hidden rounded-xl bg-card">
      {/* Drag region; the traffic lights sit in its left part. */}
      <div data-tauri-drag-region className="h-12 shrink-0 select-none" />

      {/* Logo as on novafactory.cloud: ✳ tile plus wordmark, in the app's coral. */}
      <div data-tauri-drag-region className="flex select-none items-center gap-2 px-5 pb-2 font-['Space_Grotesk',sans-serif]">
        <span className="grid h-[33px] w-[33px] place-items-center rounded-[10px] bg-primary text-[27px] leading-none text-primary-foreground">✳</span>
        <span className="flex flex-col gap-0.5 leading-none">
          <span className="text-[19px] font-bold tracking-[-1px]">
            nova<span className="font-normal">factory</span>
          </span>
          <span className="font-sans text-[10px] font-medium text-muted-foreground">From idea to pull request.</span>
        </span>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 pb-2">
        <Workspaces />
      </nav>

      <div className="flex shrink-0 items-center gap-2 border-t border-border p-2">
        <button
          onClick={() => setDialogOpen(true)}
          title="Settings"
          className="flex h-9 min-w-0 flex-1 items-center gap-3 rounded-lg px-3 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <SettingsIcon className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate text-left">{serverLabel}</span>
          <span className={cn('h-2 w-2 shrink-0 rounded-full', settings.token ? 'bg-emerald-400' : 'bg-muted-foreground/40')} title={settings.token ? 'Token set' : 'No token'} />
        </button>
      </div>
    </aside>
  );
}
