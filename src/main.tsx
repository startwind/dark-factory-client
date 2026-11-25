import { createRoot } from 'react-dom/client';
import { hydrate } from './lib/persist';
import '@fontsource/space-grotesk/400.css';
import '@fontsource/space-grotesk/700.css';
import './styles/globals.css';

// No StrictMode: a terminal mounts a real PTY, and the dev double-mount
// would spawn and kill a shell for every entry.
// The stores read their saved state when they are created, so load it first.
void hydrate().then(async () => {
  const { App } = await import('./App');
  createRoot(document.getElementById('root')!).render(<App />);
});
