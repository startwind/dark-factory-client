import { create } from 'zustand';
import type { Assignee, PrTicket, Run } from './api/types';
import { putItem } from './lib/persist';

/** Local folder entry, persisted. */
export interface PathEntry {
  id: string;
  path: string;
  label: string;
}

/** Anything the terminal on the right can be opened for. */
export interface Target {
  id: string;
  title: string;
  subtitle: string;
  /** Start directory; $HOME if empty. */
  cwd?: string;
  env: Record<string, string>;
  /** Shows the "open in Finder" button. */
  revealable?: boolean;
  /** 'ticket' shows the ticket details, 'terminal' (default) a shell. */
  view?: 'terminal' | 'ticket';
  /** The run this target belongs to (ticket view and its agent sessions). */
  ticket?: { run: Run; workspace: string; project: string };
  /** Absolute path of an agent to start instead of the plain shell. */
  command?: string;
  /** Arguments for `command` (e.g. the initial prompt). */
  args?: string[];
  /** Shell snippet run in cwd before the agent; the agent only starts if it succeeds. */
  setup?: string;
}

interface State {
  entries: PathEntry[];
  /** Local checkout per project id, chosen the first time a ticket is taken over. */
  projectDirs: Record<string, string>;
  setProjectDir: (projectId: string, path: string) => void;
  /** Assignment changes made in this session, so views update without a reload. */
  assignments: Record<string, { assignee: Assignee | null; mine: boolean }>;
  setAssignment: (runId: string, assignee: Assignee | null, mine: boolean) => void;
  /** Project the sidebar should step into (e.g. from a novafactory:// link); the sidebar clears it. */
  focusProject: string | null;
  /** Set by the sidebar to make the app ask which agent to start for this ticket. */
  askAgent: Target | null;
  /** An issue the user clicked: the app asks whether to fix it locally. */
  fixIssue: { issue: PrTicket; target: Target; dir: string } | null;
  /** Runs marked completed in this session: hidden from the sidebar. */
  completedRuns: Record<string, true>;
  markCompleted: (runId: string) => void;
  /** Targets a terminal has been opened for in this session. */
  opened: Target[];
  selectedId: string | null;
  add: (path: string, label?: string) => void;
  update: (id: string, patch: Partial<Pick<PathEntry, 'label'>>) => void;
  remove: (id: string) => void;
  openTarget: (t: Target) => void;
  closeTarget: (id: string) => void;
}

const KEY = 'nova-factory.paths';
const DIRS_KEY = 'nova-factory.project-dirs';

function loadDirs(): Record<string, string> {
  try {
    const raw = localStorage.getItem(DIRS_KEY);
    if (raw) return JSON.parse(raw) as Record<string, string>;
  } catch {
    /* ignore */
  }
  return {};
}

function load(): PathEntry[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { entries: PathEntry[] };
      if (Array.isArray(parsed.entries)) return parsed.entries;
    }
  } catch {
    /* ignore */
  }
  return [];
}

function save(entries: PathEntry[]): void {
  putItem(KEY, JSON.stringify({ entries }));
}

export function basename(path: string): string {
  const parts = path.replace(/\/+$/, '').split('/');
  return parts[parts.length - 1] || path;
}

/** Shortens the home directory to ~ for display. */
export function prettyPath(path: string): string {
  return path.replace(/^\/Users\/[^/]+/, '~');
}

export function displayLabel(e: PathEntry): string {
  return e.label || basename(e.path);
}

export const localId = (e: PathEntry) => `local:${e.id}`;

export function localTarget(e: PathEntry): Target {
  return {
    id: localId(e),
    title: displayLabel(e),
    subtitle: prettyPath(e.path),
    cwd: e.path,
    env: { NOVA_PATH: e.path },
    revealable: true,
  };
}

export const useStore = create<State>((set, get) => ({
  entries: load(),
  projectDirs: loadDirs(),
  setProjectDir: (projectId, path) => {
    const projectDirs = { ...get().projectDirs, [projectId]: path };
    set({ projectDirs });
    putItem(DIRS_KEY, JSON.stringify(projectDirs));
  },
  focusProject: null,
  askAgent: null,
  fixIssue: null,
  completedRuns: {},
  markCompleted: (runId) => set({ completedRuns: { ...get().completedRuns, [runId]: true } }),
  assignments: {},
  setAssignment: (runId, assignee, mine) => set({ assignments: { ...get().assignments, [runId]: { assignee, mine } } }),
  opened: [],
  selectedId: null,
  add: (path, label = '') => {
    let entry = get().entries.find((e) => e.path === path);
    if (!entry) {
      entry = { id: crypto.randomUUID(), path, label };
      const entries = [...get().entries, entry];
      set({ entries });
      save(entries);
    }
    get().openTarget(localTarget(entry));
  },
  update: (id, patch) => {
    const entries = get().entries.map((e) => (e.id === id ? { ...e, ...patch } : e));
    const updated = entries.find((e) => e.id === id);
    set((s) => ({
      entries,
      opened: updated ? s.opened.map((t) => (t.id === localId(updated) ? localTarget(updated) : t)) : s.opened,
    }));
    save(entries);
  },
  remove: (id) => {
    const entries = get().entries.filter((e) => e.id !== id);
    const tid = `local:${id}`;
    set((s) => ({
      entries,
      opened: s.opened.filter((t) => t.id !== tid),
      selectedId: s.selectedId === tid ? null : s.selectedId,
    }));
    save(entries);
  },
  closeTarget: (id) =>
    set((s) => {
      const opened = s.opened.filter((t) => t.id !== id);
      return { opened, selectedId: s.selectedId === id ? null : s.selectedId };
    }),
  openTarget: (t) =>
    set((s) => ({
      opened: s.opened.some((o) => o.id === t.id) ? s.opened : [...s.opened, t],
      selectedId: t.id,
    })),
}));

/** Environment every shell opened for a run gets. */
export function runEnv(workspace: string, project: string, run: Run): Record<string, string> {
  return {
    NOVA_WORKSPACE: workspace,
    NOVA_PROJECT: project,
    NOVA_RUN: run.id,
    NOVA_RUN_KIND: run.kind,
    ...(run.ticketKey ? { NOVA_TICKET: run.ticketKey } : {}),
    ...(run.branch ? { NOVA_BRANCH: run.branch } : {}),
    ...(run.prUrl ? { NOVA_PR_URL: run.prUrl } : {}),
  };
}

export function ticketTarget(workspace: string, project: string, run: Run): Target {
  return {
    id: `run:${run.id}`,
    title: run.number ? `#${run.number} ${run.title}` : run.title,
    subtitle: `${workspace} › ${project}`,
    env: runEnv(workspace, project, run),
    view: 'ticket',
    ticket: { run, workspace, project },
  };
}
