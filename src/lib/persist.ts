import { invoke } from '@tauri-apps/api/core';

/** Keys mirrored into files in the app config dir. */
const KEYS = ['nova-factory.settings', 'nova-factory.project-dirs', 'nova-factory.paths', 'nova-factory.last-agent', 'nova-factory.me', 'nova-factory.sidebar-width', 'nova-factory.run-view', 'nova-factory.run-sessions', 'nova-factory.sidebar-collapsed'];

/**
 * Call once before the stores are created: copies the files into
 * localStorage (the stores read it synchronously). A value that only exists
 * in localStorage (older versions) is written to the file.
 */
export async function hydrate(): Promise<void> {
  await Promise.all(
    KEYS.map(async (key) => {
      try {
        const data = await invoke<string | null>('store_read', { key });
        if (data !== null) localStorage.setItem(key, data);
        else {
          const local = localStorage.getItem(key);
          if (local !== null) await invoke('store_write', { key, data: local });
        }
      } catch {
        /* ignore */
      }
    }),
  );
}

/** Saves to localStorage and to the file. */
export function putItem(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
  void invoke('store_write', { key, data: value }).catch(() => {});
}
