import { create } from 'zustand';
import { putItem } from './lib/persist';

export type ServerKind = 'cloud' | 'custom';

export interface Settings {
  server: ServerKind;
  customUrl: string;
  customPort: string;
  token: string;
}

const KEY = 'nova-factory.settings';
const DEFAULTS: Settings = { server: 'cloud', customUrl: '', customPort: '', token: '' };

export const CLOUD_URL = 'https://app.novafactory.cloud';

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    /* ignore */
  }
  return DEFAULTS;
}

/** Base URL of the selected Nova Factory server. */
export function baseUrl(s: Settings): string {
  if (s.server === 'cloud') return CLOUD_URL;
  const url = s.customUrl.trim().replace(/\/+$/, '');
  const port = s.customPort.trim();
  return port ? `${url}:${port}` : url;
}

const ME_KEY = 'nova-factory.me';

function loadMe(): string {
  try {
    return localStorage.getItem(ME_KEY) ?? '';
  } catch {
    return '';
  }
}

interface State {
  /** The token owner's user id, learned from the assign response. */
  meId: string;
  setMeId: (id: string) => void;
  settings: Settings;
  dialogOpen: boolean;
  save: (s: Settings) => void;
  setDialogOpen: (open: boolean) => void;
}

export const useSettings = create<State>((set) => ({
  meId: loadMe(),
  setMeId: (meId) => {
    putItem(ME_KEY, meId);
    set({ meId });
  },
  settings: load(),
  dialogOpen: false,
  save: (settings) => {
    // TODO: the token belongs in the macOS Keychain, not in a plain file.
    putItem(KEY, JSON.stringify(settings));
    set({ settings });
  },
  setDialogOpen: (dialogOpen) => set({ dialogOpen }),
}));
