import { AlertTriangle, Loader2 } from 'lucide-react';

interface Props {
  dir: string;
  branch?: string;
  files: string[];
  busy: boolean;
  error: string | null;
  onStash: () => void;
  onCleanup: () => void;
  onClose: () => void;
}

/** The project folder has uncommitted changes: ask what to do instead of failing. */
export function DirtyDialog({ dir, branch, files, busy, error, onStash, onCleanup, onClose }: Props) {
  const shown = files.slice(0, 8);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onMouseDown={busy ? undefined : onClose}>
      <div onMouseDown={(e) => e.stopPropagation()} className="w-[480px] max-w-[92vw] space-y-4 rounded-xl border border-border bg-card p-5 shadow-2xl">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          <div>
            <h2 className="text-base font-semibold">The directory already has changes</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {files.length} file{files.length === 1 ? '' : 's'} in <span className="font-mono text-xs">{dir}</span> {files.length === 1 ? 'has' : 'have'} local changes
              {branch ? <> that would be overwritten when switching to <span className="font-mono text-xs">{branch}</span></> : null}. What should happen?
            </p>
          </div>
        </div>

        <ul className="max-h-40 overflow-y-auto rounded-lg bg-secondary/60 p-2 font-mono text-[11px] leading-relaxed">
          {shown.map((f) => (
            <li key={f} className="truncate">{f}</li>
          ))}
          {files.length > shown.length && <li className="text-muted-foreground">… and {files.length - shown.length} more</li>}
        </ul>

        <div className="space-y-2">
          <button disabled={busy} onClick={onCleanup} className="w-full rounded-lg border border-border px-4 py-2.5 text-left text-sm hover:bg-accent disabled:opacity-50">
            <span className="block font-medium">Clean up myself</span>
            <span className="block text-xs text-muted-foreground">Opens a shell in the folder (with <code>git status</code>). Then click “Take over ticket” again.</span>
          </button>
          <button disabled={busy} onClick={onStash} className="w-full rounded-lg border border-primary bg-accent px-4 py-2.5 text-left text-sm hover:bg-accent/70 disabled:opacity-50">
            <span className="flex items-center gap-2 font-medium">{busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Stash changes and continue</span>
            <span className="block text-xs text-muted-foreground">Nothing is lost: restore with <code>git stash pop</code>.</span>
          </button>
        </div>

        {error && <p className="rounded-lg bg-destructive/15 px-3 py-2 text-xs text-destructive">Stash failed: {error}</p>}

        <div className="flex justify-end">
          <button disabled={busy} onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
