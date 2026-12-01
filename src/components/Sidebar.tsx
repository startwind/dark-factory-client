import {
  ArrowLeft,
  List,
  PanelLeftClose,
  Rows3,
  ChevronRight,
  RefreshCw,
  Settings as SettingsIcon,
  Boxes,
} from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { putItem } from '../lib/persist';
import { resolveResume, runSession } from '../agents';
import { useAgents } from '../agents';
import { createClient } from '../api/client';
import type { PrTicket, Project, Run, RunStatus, Workspace } from '../api/types';
import { HoverTip } from './HoverTip';
import { cn } from '../lib/utils';
import { baseUrl, useSettings } from '../settings';
import { prettyPath, ticketTarget, useStore } from '../store';

const ITEM = 'group flex h-9 select-none items-center gap-3 rounded-lg px-3 text-sm transition-colors';
const LABEL = 'select-none text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/70';
const rowColor = (active: boolean) =>
  active ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground';

interface ProjectNode {
  project: Project;
  runs: Run[] | null; // null = could not be loaded
}
interface WorkspaceNode {
  ws: Workspace;
  projects: ProjectNode[];
}

/** Runs of one project that are not completed yet. */
function openRuns(node: ProjectNode, completed: Record<string, true>): Run[] | null {
  return node.runs && node.runs.filter((r) => !completed[r.id]);
}

const STATUS_LABEL: Record<RunStatus, string> = {
  queued: 'Queued',
  running: 'Running',
  success: 'Succeeded',
  failed: 'Failed',
  open: 'Open',
  merged: 'Merged',
  closed: 'Closed',
  in_review: 'In review',
};

/** Title, key, status, assignee and branch: shown in the detail view and, identically, in the tooltip. */
function RunDetail({ run, clamp, checkedOut }: { run: Run; clamp: boolean; checkedOut: boolean }) {
  return (
    <span className="min-w-0 flex-1">
      <span className={cn('break-words text-[13px] leading-snug text-foreground', clamp && 'line-clamp-2')}>{run.title}</span>
      <span className="mt-1 flex flex-wrap gap-x-2 text-[11px] opacity-70">
        {run.ticketKey && <span>{run.ticketKey}</span>}
        {run.number && <span>#{run.number}</span>}
        <span>{STATUS_LABEL[run.status]}</span>
        {run.assignee && <span>· {run.assignee.name}</span>}
        {checkedOut && <span className="opacity-100 rounded bg-primary px-1.5 py-px text-[10px] font-medium leading-4 text-white">Checked out</span>}
      </span>
      {run.branch && <span className={cn('mt-0.5 block font-mono text-[10px] opacity-60', clamp ? 'truncate' : 'break-all')}>{run.branch}</span>}
    </span>
  );
}

/** Step 1: a project in the list; clicking it opens its tickets. */
function ProjectRow({ node, onOpen }: { node: ProjectNode; onOpen: () => void }) {
  const completed = useStore((s) => s.completedRuns);
  const runs = openRuns(node, completed);
  return (
    <div role="button" tabIndex={0} onClick={onOpen} className={cn(ITEM, 'cursor-default', rowColor(false))}>
      <Boxes className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate">{node.project.name}</span>
      <span className="shrink-0 text-xs opacity-60">{runs ? runs.length : '!'}</span>
      <ChevronRight className="h-3.5 w-3.5 shrink-0" />
    </div>
  );
}

type RunView = 'list' | 'detail';
const VIEW_KEY = 'nova-factory.run-view';

function loadView(): RunView {
  try {
    return localStorage.getItem(VIEW_KEY) === 'detail' ? 'detail' : 'list';
  } catch {
    return 'list';
  }
}

/** Branch currently checked out in the project's local folder ('' = unknown). Re-read on window focus. */
function useCheckedOutBranch(dir: string | undefined): string {
  const [branch, setBranch] = useState('');
  useEffect(() => {
    if (!dir) {
      setBranch('');
      return;
    }
    let cancelled = false;
    const read = () =>
      invoke<{ is_repo: boolean; branch: string }>('git_status', { dir })
        .then((st) => !cancelled && setBranch(st.is_repo ? st.branch : ''))
        .catch(() => !cancelled && setBranch(''));
    void read();
    window.addEventListener('focus', read);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', read);
    };
  }, [dir]);
  return branch;
}

const TYPE_CLS = (type: string) =>
  /secur/i.test(type) ? 'bg-destructive/20 text-destructive' : /bug/i.test(type) ? 'bg-amber-500/20 text-amber-400' : 'bg-secondary text-muted-foreground';

/** Bugs and security issues reported on the pull request of the checked-out branch. */
function PrIssues({ projectId, number, onPick }: { projectId: string; number: number; onPick: (t: PrTicket) => void }) {
  const settings = useSettings((s) => s.settings);
  const [items, setItems] = useState<PrTicket[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      createClient(settings)
        .listPrTickets(projectId, number)
        .then((t) => {
          if (cancelled) return;
          setItems(t);
          setError(null);
        })
        .catch((e) => !cancelled && setError(String(e instanceof Error ? e.message : e)));
    setItems(null);
    void load();
    window.addEventListener('focus', load);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', load);
    };
  }, [settings, projectId, number]);

  const count = (re: RegExp) => items?.filter((t) => re.test(t.type)).length ?? 0;
  const bugs = count(/bug/i);
  const security = count(/secur/i);

  return (
    <div className="mt-3">
      <div className="mx-3 mb-2 flex items-center gap-2">
        <p className={cn(LABEL, 'truncate')}>Issues on #{number}</p>
        <span className="h-px flex-1 bg-border" />
        {items && items.length > 0 && (
          <span className="shrink-0 text-[10px] text-muted-foreground">
            {[bugs && `${bugs} ${bugs === 1 ? 'bug' : 'bugs'}`, security && `${security} security`].filter(Boolean).join(' · ') || items.length}
          </span>
        )}
      </div>
      {error && (
        <p className="px-3 py-1.5 text-xs text-destructive">
          {/\b401\b/.test(error) ? 'Issues are not available on this server (401).' : `Could not load issues: ${error}`}
        </p>
      )}
      {!error && !items && <p className="px-3 py-1.5 text-xs text-muted-foreground">Loading issues…</p>}
      {items?.length === 0 && <p className="px-3 py-1.5 text-xs text-muted-foreground">No issues reported</p>}
      <div className="space-y-0.5">
        {items?.map((t) => (
          <div
            key={t.key}
            role="button"
            tabIndex={0}
            title={t.name}
            onClick={() => onPick(t)}
            className="flex cursor-default select-none items-start gap-2 rounded-lg px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <span className={cn('mt-px shrink-0 rounded px-1.5 py-px text-[10px] font-medium leading-4', TYPE_CLS(t.type))}>{t.type}</span>
            <span className="min-w-0 flex-1 break-words">{t.name}</span>
            <span className="shrink-0 text-[10px] opacity-60">{t.status}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Step 3: one run. Its title is the heading; below it the run's facts and the issues reported on its PR. */
function RunStep({ node, run, checkedOut, onBack, onPick }: { node: ProjectNode; run: Run; checkedOut: boolean; onBack: () => void; onPick: (t: PrTicket) => void }) {
  const rows: [string, React.ReactNode][] = [['Status', STATUS_LABEL[run.status]]];
  if (run.ticketKey) rows.push(['Ticket', run.ticketKey]);
  if (run.number) rows.push(['Pull request', `#${run.number}`]);
  if (run.branch) rows.push(['Branch', <span key="b" className="break-all font-mono text-[11px]">{run.branch}</span>]);
  rows.push(['Assignee', run.assignee?.name ?? 'Unassigned']);
  if (run.openedAt) rows.push(['In review since', new Date(run.openedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })]);

  return (
    <div>
      <button onClick={onBack} title="Back to tickets" className="flex w-full cursor-default select-none items-start gap-3 rounded-lg px-3 py-2 text-left font-medium text-foreground transition-colors hover:bg-accent">
        <ArrowLeft className="mt-0.5 h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1 break-words text-sm leading-snug">
          {run.title}
          {checkedOut && <span className="ml-2 inline-block rounded bg-primary px-1.5 py-px align-middle text-[10px] font-medium leading-4 text-white">Checked out</span>}
        </span>
      </button>
      <div className="mx-3 mb-2 mt-3 h-px bg-border" />

      <div className="px-3">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="min-w-0 break-words">{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      {run.number && <PrIssues projectId={node.project.id} number={run.number} onPick={onPick} />}
    </div>
  );
}

/** Step 2: only the tickets of the chosen project, with the project name and a back arrow above. */
function ProjectTickets({ wsName, node, onBack }: { wsName: string; node: ProjectNode; onBack: () => void }) {
  const { selectedId, opened, openTarget, completedRuns, projectDirs } = useStore();
  const dir = projectDirs[node.project.id];
  const current = useCheckedOutBranch(dir);
  // The ticket of whatever is open: its ticket view or one of its sessions.
  const activeRunId = opened.find((t) => t.id === selectedId)?.ticket?.run.id;
  const { project } = node;
  const runs = openRuns(node, completedRuns);
  // Step 3: the run whose details are shown (null = the ticket list).
  const [runId, setRunId] = useState<string | null>(null);
  const [view, setViewState] = useState<RunView>(loadView);
  const setView = (v: RunView) => {
    setViewState(v);
    putItem(VIEW_KEY, v);
  };

  // Taking a ticket over opens an agent session for it: only then step into the ticket.
  const sessionRunId = opened.find((t) => t.id === selectedId && t.view !== 'ticket')?.ticket?.run.id;
  useEffect(() => {
    if (sessionRunId && runs?.some((r) => r.id === sessionRunId)) setRunId(sessionRunId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionRunId]);

  const stepRun = runId ? runs?.find((r) => r.id === runId) : undefined;
  if (stepRun)
    return (
      <RunStep
        node={node}
        run={stepRun}
        checkedOut={!!stepRun.branch && stepRun.branch === current}
        onBack={() => setRunId(null)}
        onPick={(issue) => dir && useStore.setState({ fixIssue: { issue, target: ticketTarget(wsName, project.name, stepRun), dir } })}
      />
    );

  return (
    <div>
      <div className="flex items-center gap-1">
        <button
          onClick={onBack}
          title="Back to projects"
          className={cn(ITEM, 'min-w-0 flex-1 cursor-default font-medium text-foreground', 'hover:bg-accent')}
        >
          <ArrowLeft className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate text-left">{project.name}</span>
        </button>
        <div className="flex shrink-0 rounded-lg bg-secondary/60 p-0.5">
          {([['list', List, 'List view'], ['detail', Rows3, 'Detail view']] as const).map(([v, Icon, label]) => (
            <button
              key={v}
              title={label}
              onClick={() => setView(v)}
              className={cn('grid h-7 w-7 place-items-center rounded-md transition-colors', view === v ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground')}
            >
              <Icon className="h-3.5 w-3.5" />
            </button>
          ))}
        </div>
      </div>
      <div className="mx-3 mb-1 mt-3 h-px bg-border" />

      <div className="space-y-0.5">
        {runs === null && <p className="px-3 py-1.5 text-xs text-destructive">Could not be loaded</p>}
        {runs?.map((run) => {
          const isOut = !!run.branch && run.branch === current;
          return (
            <HoverTip
              key={run.id}
              disabled={view === 'detail'}
              content={
                <span className="flex items-start gap-2">
                  <RunDetail run={run} clamp={false} checkedOut={isOut} />
                </span>
              }
            >
              {(tip) => (
                <div
                  {...tip}
                  role="button"
                  tabIndex={0}
                  onClick={async () => {
                    const t = ticketTarget(wsName, project.name, run);
                    // Not taken over yet: only show the ticket, stay in the list.
                    if (!(dir && isOut)) return openTarget(t);
                    setRunId(run.id);
                    // Already checked out: straight to the code, no take-over needed.
                    const existing = opened.find((o) => o.view !== 'ticket' && o.ticket?.run.id === run.id);
                    if (existing) return openTarget(existing);
                    // Pick up the last agent conversation for this ticket, if we know it.
                    const last = runSession(run.id);
                    const agent = last && useAgents.getState().agents.find((a) => a.id === last.agentId);
                    const resume = agent && (await resolveResume(agent.id, dir, last?.sessionId));
                    // Nothing remembered: ask which agent to use.
                    if (!resume || !agent) return useStore.setState({ askAgent: t });
                    openTarget({
                      id: `session:${run.id}:${Date.now()}`,
                      title: `${agent.name} · ${run.title}`,
                      subtitle: prettyPath(dir),
                      cwd: dir,
                      revealable: true,
                      env: { ...t.env, NOVA_AGENT: agent.id },
                      command: agent.path,
                      args: resume,
                      view: 'terminal',
                      ticket: t.ticket,
                    });
                  }}
                  className={cn(
                    'flex cursor-default select-none gap-2 rounded-lg px-2 text-xs transition-colors',
                    view === 'detail' ? 'items-start py-2' : 'h-8 items-center',
                    rowColor(activeRunId === run.id),
                    activeRunId === run.id && 'ring-1 ring-primary/50',
                  )}
                >
                  {view === 'detail' ? (
                    <RunDetail run={run} clamp checkedOut={isOut} />
                  ) : (
                    <>
                      <span className="min-w-0 flex-1 truncate">{run.title}</span>
                      {isOut && <span className="shrink-0 rounded bg-primary px-1.5 py-px text-[10px] font-medium leading-4 text-white">Checked out</span>}
                      {run.number && <span className="shrink-0 opacity-60">#{run.number}</span>}
                    </>
                  )}
                </div>
              )}
            </HoverTip>
          );
        })}
        {runs?.length === 0 && <p className="px-3 py-1.5 text-xs text-muted-foreground">No tickets left</p>}
      </div>
    </div>
  );
}

function RefreshButton({ onClick, spinning }: { onClick: () => void; spinning: boolean }) {
  return (
    <button title="Refresh" onClick={onClick} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
      <RefreshCw className={`h-4 w-4 ${spinning ? 'animate-spin' : ''}`} />
    </button>
  );
}

function Workspaces({ tick, onCount, onLoading }: { tick: number; onCount: (n: number) => void; onLoading: (b: boolean) => void }) {
  const settings = useSettings((s) => s.settings);
  const [data, setData] = useState<WorkspaceNode[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The project whose tickets are shown; null = the project list.
  const completed = useStore((st) => st.completedRuns);
  const [chosen, setChosen] = useState<string | null>(null);
  // A link asked for this project: step into it.
  const focusProject = useStore((st) => st.focusProject);
  useEffect(() => {
    if (!focusProject) return;
    setChosen(focusProject);
    useStore.setState({ focusProject: null });
  }, [focusProject]);

  const configured = settings.server === 'cloud' || baseUrl(settings) !== '';

  useEffect(() => {
    let cancelled = false;
    setError(null);
    onLoading(true);
    const started = Date.now();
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
                const meId = useSettings.getState().meId;
                // Only unassigned runs and the ones assigned to me.
                const runs = (await client.listReviews(project.id)).filter((r) => !r.assignee || (meId !== '' && r.assignee.id === meId));
                return { project, runs };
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
      .catch((e) => !cancelled && setError(String(e)))
      // Keep the spinner visible for a moment so a fast refresh is still noticeable.
      .finally(() => setTimeout(() => !cancelled && onLoading(false), Math.max(0, 700 - (Date.now() - started))));
    return () => {
      cancelled = true;
    };
  }, [settings, tick]);

  // Number of open tickets, for the collapsed sidebar.
  // With a project chosen only its tickets count.
  const count = data
    ? data.reduce((n, w) => n + w.projects.filter((p) => !chosen || p.project.id === chosen).reduce((m, p) => m + (openRuns(p, completed)?.length ?? 0), 0), 0)
    : 0;
  useEffect(() => onCount(count), [count, onCount]);

  if (!configured) return <p className="px-3 py-4 text-xs text-muted-foreground">Set the server in the settings.</p>;
  if (error) return <p className="px-3 py-4 text-xs text-destructive">Could not load workspaces: {error}</p>;
  if (!data) return <p className="px-3 py-4 text-xs text-muted-foreground">Loading workspaces…</p>;
  if (data.length === 0)
    return (
      <p className="px-3 py-4 text-xs text-muted-foreground">Nothing in review</p>
    );

  // Drop projects whose tickets were all completed, and workspaces left empty.
  const shown = data
    .map((n) => ({ ...n, projects: n.projects.filter((p) => p.runs === null || (openRuns(p, completed)?.length ?? 0) > 0) }))
    .filter((n) => n.projects.length > 0);
  const hit = chosen ? shown.flatMap((n) => n.projects.map((p) => ({ ws: n.ws, p }))).find((x) => x.p.project.id === chosen) : undefined;
  if (hit) return <ProjectTickets wsName={hit.ws.name} node={hit.p} onBack={() => setChosen(null)} />;

  return (
    <>
      {shown.map((node) => (
        <section key={node.ws.id} className="pb-2">
          {/* The workspace name is the divider. */}
          <div className="flex items-center gap-2 px-3 pb-1 pt-3">
            <p className={cn(LABEL, 'truncate')} title={node.ws.role}>
              {node.ws.name}
            </p>
            <span className="h-px flex-1 bg-border" />
          </div>
          <div className="space-y-0.5">
            {node.projects.map((p) => (
              <ProjectRow key={p.project.id} node={p} onOpen={() => setChosen(p.project.id)} />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

const COLLAPSED_KEY = 'nova-factory.sidebar-collapsed';
const COLLAPSED_W = 91;
const REFRESH_MS = 10 * 60 * 1000;
const WIDTH_KEY = 'nova-factory.sidebar-width';
const MIN_W = 200;
const MAX_W = 600;
const clampW = (w: number) => Math.min(MAX_W, Math.max(MIN_W, w));

function loadWidth(): number {
  try {
    const n = Number(localStorage.getItem(WIDTH_KEY));
    if (n) return clampW(n);
  } catch {
    /* ignore */
  }
  return 256;
}

export function Sidebar() {
  const [width, setWidth] = useState(loadWidth);
  const [dragging, setDragging] = useState(false);
  const [collapsed, setCollapsedState] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const setCollapsed = (c: boolean) => {
    setCollapsedState(c);
    putItem(COLLAPSED_KEY, c ? '1' : '0');
  };
  // A link focuses a project: make sure the sidebar is visible.
  const linkedProject = useStore((st) => st.focusProject);
  useEffect(() => {
    if (linkedProject) setCollapsed(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedProject]);
  const [count, setCount] = useState(0);

  const startDrag = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setDragging(true);
    let last = 0;
    const move = (ev: MouseEvent) => {
      last = clampW(ev.clientX - 10); // 10px outer margin
      setWidth(last);
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      setDragging(false);
      if (last) putItem(WIDTH_KEY, String(last));
    };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  }, []);

  const setDialogOpen = useSettings((s) => s.setDialogOpen);
  const settings = useSettings((s) => s.settings);
  const [tick, setTick] = useState(0);
  const [loading, setLoading] = useState(false);
  // Look for new PRs every 10 minutes.
  useEffect(() => {
    const t = window.setInterval(() => setTick((n) => n + 1), REFRESH_MS);
    return () => window.clearInterval(t);
  }, []);
  const serverLabel = useMemo(() => (settings.server === 'cloud' ? 'app.novafactory.cloud' : baseUrl(settings) || 'Custom'), [settings]);

  return (
    <div className="relative flex shrink-0">
    <aside style={{ width: collapsed ? COLLAPSED_W : width }} className="m-2.5 mr-0 flex shrink-0 flex-col overflow-hidden rounded-xl bg-card">
      {/* Drag region; the traffic lights sit in its left part. */}
      <div data-tauri-drag-region className="flex h-12 shrink-0 select-none items-center justify-end pr-2">
        {!collapsed && (
          <button
            title="Collapse sidebar"
            onClick={() => setCollapsed(true)}
            className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
      </div>

      {collapsed && (
        <div className="flex flex-1 flex-col items-center pt-3">
          <button
            title={`${count} open ${count === 1 ? 'PR' : 'PRs'} – click to expand`}
            onClick={() => setCollapsed(false)}
            className="grid h-10 w-10 place-items-center rounded-full bg-primary text-sm font-semibold text-white shadow transition-colors hover:bg-primary/85"
          >
            {count}
          </button>
        </div>
      )}

      {/* Stays mounted while collapsed, so the count keeps updating. */}
      <div className={cn('flex min-h-0 flex-1 flex-col', collapsed && 'hidden')}>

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
        <Workspaces tick={tick} onCount={setCount} onLoading={setLoading} />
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
        <RefreshButton spinning={loading} onClick={() => setTick((t) => t + 1)} />
      </div>
      </div>
    </aside>
    {/* Drag handle in the gap between sidebar and content. */}
    <div
      onMouseDown={collapsed ? undefined : startDrag}
      onDoubleClick={() => {
        setWidth(256);
        putItem(WIDTH_KEY, '256');
      }}
      title="Drag to resize (double-click to reset)"
      className={cn("absolute inset-y-2.5 -right-2 z-10 w-3", collapsed ? "pointer-events-none" : "cursor-col-resize")}
    >
      <div className={cn('mx-auto h-full w-0.5 rounded-full transition-colors', dragging ? 'bg-primary' : 'hover:bg-primary/60')} />
    </div>
    </div>
  );
}
