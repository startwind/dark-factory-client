import { invoke } from '@tauri-apps/api/core';
import { create } from 'zustand';
import { putItem } from './lib/persist';

export interface Agent {
  id: string;
  name: string;
  path: string;
}

interface State {
  agents: Agent[];
  detecting: boolean;
  detected: boolean;
  detect: () => Promise<void>;
}

/** Agent CLIs found on this machine; detected once at app start. */
export const useAgents = create<State>((set, get) => ({
  agents: [],
  detecting: false,
  detected: false,
  detect: async () => {
    if (get().detecting) return;
    set({ detecting: true });
    try {
      set({ agents: await invoke<Agent[]>('detect_agents'), detected: true });
    } catch {
      set({ agents: [], detected: true });
    } finally {
      set({ detecting: false });
    }
  },
}));

const LAST = 'nova-factory.last-agent';
export const lastAgentId = (): string | null => {
  try {
    return localStorage.getItem(LAST);
  } catch {
    return null;
  }
};
export const rememberAgent = (id: string): void => {
  putItem(LAST, id);
};

/** Flags that hand an initial prompt to each agent CLI (default: positional argument). */
const PROMPT_ARGS: Record<string, (p: string) => string[]> = {
  gemini: (p) => ['-i', p],
  opencode: (p) => ['--prompt', p],
  aider: () => [], // --message would exit after one answer
};

export function promptArgs(agentId: string, prompt: string): string[] {
  return (PROMPT_ARGS[agentId] ?? ((p) => [p]))(prompt);
}

// --- Last agent (and session) per run, to pick the conversation up again later ---

export interface RunSession {
  agentId: string;
  /** Known only for agents that let us choose it up front (Claude). */
  sessionId?: string;
}

const RUN_SESSIONS = 'nova-factory.run-sessions';

function loadRunSessions(): Record<string, RunSession> {
  try {
    const raw = localStorage.getItem(RUN_SESSIONS);
    if (raw) return JSON.parse(raw) as Record<string, RunSession>;
  } catch {
    /* ignore */
  }
  return {};
}

export const runSession = (runId: string): RunSession | undefined => loadRunSessions()[runId];

export function rememberRunSession(runId: string, session: RunSession): void {
  putItem(RUN_SESSIONS, JSON.stringify({ ...loadRunSessions(), [runId]: session }));
}

/** Claude can be told its session id up front, so we can resume exactly that conversation. */
export function newSessionId(agentId: string): string | undefined {
  return agentId === 'claude' ? crypto.randomUUID() : undefined;
}

export function sessionArgs(agentId: string, sessionId?: string): string[] {
  return agentId === 'claude' && sessionId ? ['--session-id', sessionId] : [];
}

/**
 * Like resumeArgs, but for Claude it first checks that the conversation really was saved
 * (resuming a session that never got a message fails with "No conversation found").
 */
export async function resolveResume(agentId: string, dir: string, sessionId?: string): Promise<string[] | null> {
  if (agentId !== 'claude') return resumeArgs(agentId, sessionId);
  try {
    const found = await invoke<string>('claude_session', { dir, id: sessionId ?? null });
    if (found === 'exact') return ['--resume', sessionId!];
    return null;
  } catch {
    return resumeArgs(agentId, sessionId);
  }
}

/** Arguments that continue the previous conversation in the project folder; null = no resume known. */
export function resumeArgs(agentId: string, sessionId?: string): string[] | null {
  switch (agentId) {
    // Only continue what is provably this ticket's conversation. "Last session in this folder"
    // (--continue / --last) would pick up another ticket's work in the same checkout.
    case 'claude':
      return sessionId ? ['--resume', sessionId] : null;
    case 'codex':
      return ['resume']; // opens Codex's own session picker
    default:
      return null;
  }
}
