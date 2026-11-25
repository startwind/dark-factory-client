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
