import { createRoot } from 'react-dom/client';
import { hydrate } from './lib/persist';
import '@fontsource/space-grotesk/400.css';
import '@fontsource/space-grotesk/700.css';
// xterm's own stylesheet: without it its hidden helper elements (input
// textarea, char-measure rows) show up as garbage above the terminal.
import '@xterm/xterm/css/xterm.css';
import './styles/globals.css';

// The webview's default context menu offers "Reload"; the app has no use for it.
// Text fields keep theirs for copy/paste.
document.addEventListener('contextmenu', (e) => {
  const t = e.target as HTMLElement | null;
  if (t?.closest('input, textarea')) return;
  e.preventDefault();
});

// No StrictMode: a terminal mounts a real PTY, and the dev double-mount
// would spawn and kill a shell for every entry.
// The stores read their saved state when they are created, so load it first.
void hydrate().then(async () => {
  const { App } = await import('./App');
  createRoot(document.getElementById('root')!).render(<App />);
});
