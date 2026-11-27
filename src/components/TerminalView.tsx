import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { open } from '@tauri-apps/plugin-shell';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { Terminal } from '@xterm/xterm';
import { useEffect, useRef } from 'react';

interface Props {
  id: string;
  cwd?: string;
  env: Record<string, string>;
  command?: string;
  args?: string[];
  setup?: string;
  active: boolean;
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * One PTY-backed shell per opened target. All terminals stay mounted (the
 * inactive ones are just hidden), so switching entries never loses a
 * running session.
 */
export function TerminalView({ id, cwd, env, command, args, setup, active }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const termRef = useRef<Terminal | null>(null);
  // Read once at spawn: editing the entry later must not kill the session.
  const startRef = useRef({ cwd, env, command, args, setup });
  startRef.current = { cwd, env, command, args, setup };

  useEffect(() => {
    const el = host.current;
    if (!el) return;

    const css = getComputedStyle(document.documentElement);
    const hsl = (v: string) => `hsl(${css.getPropertyValue(v).trim().replace(/ /g, ', ')})`;

    const term = new Terminal({
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, monospace',
      fontSize: 13,
      cursorBlink: true,
      allowProposedApi: true,
      // TUIs (codex, vim, htop) grab the mouse; ⌥-drag selects anyway.
      macOptionClickForcesSelection: true,
      rightClickSelectsWord: true,
      theme: {
        background: hsl('--card'),
        foreground: '#e6e3ee',
        cursor: hsl('--primary'),
        cursorAccent: hsl('--card'),
        selectionBackground: 'rgba(233, 98, 61, 0.35)',
      },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new WebLinksAddon((_e, uri) => void open(uri)));
    term.open(el);
    // xterm keeps its own selection (not a DOM one), so the menu's Copy
    // finds nothing: ⌘C has to be wired up by hand. ⌘V is left to the
    // Edit menu's Paste, which xterm handles.
    term.attachCustomKeyEventHandler((e) => {
      if (e.type === 'keydown' && e.metaKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'c' && term.hasSelection()) {
        void navigator.clipboard.writeText(term.getSelection());
        return false;
      }
      return true;
    });
    fit.fit();
    termRef.current = term;
    fitRef.current = fit;

    let disposed = false;
    const unlisten: UnlistenFn[] = [];

    void (async () => {
      const [onData, onExit] = await Promise.all([
        listen<{ id: string; data: string }>('pty-data', (e) => {
          if (e.payload.id === id) term.write(b64ToBytes(e.payload.data));
        }),
        listen<{ id: string }>('pty-exit', (e) => {
          if (e.payload.id === id) term.write('\r\n\x1b[2m[Process exited]\x1b[0m\r\n');
        }),
      ]);
      if (disposed) {
        onData();
        onExit();
        return;
      }
      unlisten.push(onData, onExit);
      try {
        await invoke('pty_spawn', { id, cols: term.cols, rows: term.rows, path: startRef.current.cwd ?? null, env: startRef.current.env, command: startRef.current.command ?? null, args: startRef.current.args ?? null, setup: startRef.current.setup ?? null });
      } catch (err) {
        term.write(`\x1b[31mCould not start shell: ${String(err)}\x1b[0m\r\n`);
      }
    })();

    const input = term.onData((data) => void invoke('pty_write', { id, data }));
    const resize = term.onResize(({ cols, rows }) => void invoke('pty_resize', { id, cols, rows }));
    const ro = new ResizeObserver(() => {
      if (el.offsetParent !== null) fit.fit();
    });
    ro.observe(el);

    return () => {
      disposed = true;
      ro.disconnect();
      input.dispose();
      resize.dispose();
      unlisten.forEach((u) => u());
      void invoke('pty_kill', { id });
      term.dispose();
    };
  }, [id]);

  // Dropping files (e.g. screenshots) onto the window pastes their shell-quoted
  // paths into the active terminal, which agents like Codex pick up as attachments.
  useEffect(() => {
    if (!active) return;
    let off: (() => void) | undefined;
    let gone = false;
    void getCurrentWebview()
      .onDragDropEvent((e) => {
        if (e.payload.type !== 'drop' || !e.payload.paths.length) return;
        const text = e.payload.paths.map((p) => `'${p.replace(/'/g, `'\\''`)}'`).join(' ') + ' ';
        termRef.current?.paste(text);
        termRef.current?.focus();
      })
      .then((u) => (gone ? u() : (off = u)));
    return () => {
      gone = true;
      off?.();
    };
  }, [active]);

  useEffect(() => {
    if (!active) return;
    // Refit after becoming visible, then give it keyboard focus.
    requestAnimationFrame(() => {
      fitRef.current?.fit();
      termRef.current?.focus();
    });
  }, [active]);

  return <div ref={host} className="h-full w-full" style={{ display: active ? 'block' : 'none' }} />;
}
