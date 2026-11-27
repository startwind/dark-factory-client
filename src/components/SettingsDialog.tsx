import { Eye, EyeOff, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { cn } from '../lib/utils';
import { baseUrl, CLOUD_URL, useSettings, type ServerKind, type Settings } from '../settings';

const INPUT =
  'w-full rounded-lg border border-border bg-secondary px-3 py-2 text-sm outline-none focus:border-ring disabled:opacity-50';

export function SettingsDialog() {
  const { settings, save, dialogOpen, setDialogOpen } = useSettings();
  if (!dialogOpen) return null;
  return <Form key="form" initial={settings} onSave={(s) => { save(s); setDialogOpen(false); }} onClose={() => setDialogOpen(false)} />;
}

function Form({ initial, onSave, onClose }: { initial: Settings; onSave: (s: Settings) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(initial);
  const [showToken, setShowToken] = useState(false);
  const set = (patch: Partial<Settings>) => setDraft((d) => ({ ...d, ...patch }));
  const custom = draft.server === 'custom';
  const customInvalid = custom && !/^https?:\/\/.+/i.test(draft.customUrl.trim());

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!customInvalid) onSave(draft);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onMouseDown={onClose}>
      <form
        onSubmit={submit}
        onMouseDown={(e) => e.stopPropagation()}
        className="w-[460px] max-w-[92vw] space-y-4 rounded-xl border border-border bg-card p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Settings</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        <fieldset className="space-y-2">
          <legend className="mb-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/70">Server</legend>
          {(
            [
              ['cloud', 'app.novafactory.cloud'],
              ['custom', 'Custom'],
            ] as [ServerKind, string][]
          ).map(([value, label]) => (
            <label
              key={value}
              className={cn(
                'flex cursor-default items-center gap-3 rounded-lg border px-3 py-2 text-sm',
                draft.server === value ? 'border-primary bg-accent' : 'border-border hover:bg-accent/50',
              )}
            >
              <input type="radio" name="server" checked={draft.server === value} onChange={() => set({ server: value })} className="accent-[hsl(var(--primary))]" />
              {label}
            </label>
          ))}

          {custom && (
            <div className="flex gap-2 pt-1">
              <input
                autoFocus
                value={draft.customUrl}
                onChange={(e) => set({ customUrl: e.target.value })}
                placeholder="https://factory.example.com"
                className={cn(INPUT, 'flex-1', customInvalid && draft.customUrl && 'border-destructive')}
              />
              <input
                value={draft.customPort}
                onChange={(e) => set({ customPort: e.target.value.replace(/\D/g, '').slice(0, 5) })}
                placeholder="Port"
                inputMode="numeric"
                className={cn(INPUT, 'w-24')}
              />
            </div>
          )}
          <p className="px-1 text-xs text-muted-foreground">{custom ? baseUrl(draft) || 'Enter URL and port' : CLOUD_URL}</p>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="mb-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/70">User token</legend>
          <div className="relative">
            <input
              type={showToken ? 'text' : 'password'}
              value={draft.token}
              onChange={(e) => set({ token: e.target.value })}
              placeholder="Paste token"
              autoComplete="off"
              spellCheck={false}
              className={cn(INPUT, 'pr-10 font-mono')}
            />
            <button
              type="button"
              onClick={() => setShowToken((v) => !v)}
              title={showToken ? 'Hide' : 'Show'}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
            >
              {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </fieldset>

        {!draft.token.trim() && (
          <p className="rounded-lg bg-secondary px-3 py-2 text-xs text-muted-foreground">
            Without a token the sidebar shows mock data.
          </p>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground">
            Cancel
          </button>
          <button
            type="submit"
            disabled={customInvalid}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/85 disabled:opacity-50"
          >
            Save
          </button>
        </div>
      </form>
    </div>
  );
}
