import { invoke } from '@tauri-apps/api/core';
import { Loader2, Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';

interface Preview {
  base: string;
  files: number;
  insertions: number;
  deletions: number;
  changed: string[];
  untracked: string[];
  ahead: number;
}

interface Props {
  dir: string;
  onDone: () => void;
  onClose: () => void;
}

/** Shows how much work a revert throws away and asks for confirmation. */
export function RevertDialog({ dir, onDone, onClose }: Props) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    invoke<Preview>('git_revert_preview', { dir })
      .then(setPreview)
      .catch((e) => setError(String(e)));
  }, [dir]);

  const nothing = !!preview && preview.files === 0 && preview.untracked.length === 0 && preview.ahead === 0;
  const lines = preview ? [...preview.changed, ...preview.untracked.map((f) => `?  ${f}`)] : [];

  async function revert() {
    setBusy(true);
    setError(null);
    try {
      await invoke('git_revert', { dir });
      onDone();
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onMouseDown={busy ? undefined : onClose}>
      <div onMouseDown={(e) => e.stopPropagation()} className="w-[500px] max-w-[92vw] space-y-4 rounded-xl border border-border bg-card p-5 shadow-2xl">
        <div className="flex items-start gap-3">
          <Undo2 className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
          <div className="min-w-0">
            <h2 className="text-base font-semibold">Revert all changes?</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              The folder goes back to <span className="font-mono text-xs">{preview?.base ?? '…'}</span>. This cannot be undone.
            </p>
          </div>
        </div>

        {!preview && !error && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Measuring what would be lost…
          </p>
        )}

        {preview && (
          <>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-secondary/60 p-2">
                <p className="text-lg font-semibold">{preview.files + preview.untracked.length}</p>
                <p className="text-[11px] text-muted-foreground">files</p>
              </div>
              <div className="rounded-lg bg-secondary/60 p-2">
                <p className="text-lg font-semibold">
                  <span className="text-emerald-400">+{preview.insertions}</span> <span className="text-destructive">−{preview.deletions}</span>
                </p>
                <p className="text-[11px] text-muted-foreground">lines</p>
              </div>
              <div className="rounded-lg bg-secondary/60 p-2">
                <p className="text-lg font-semibold">{preview.ahead}</p>
                <p className="text-[11px] text-muted-foreground">unpushed commits</p>
              </div>
            </div>
            {preview.untracked.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {preview.untracked.length} new file{preview.untracked.length === 1 ? '' : 's'} (untracked, lines not counted) will be deleted.
              </p>
            )}
            {lines.length > 0 && (
              <ul className="max-h-40 overflow-y-auto rounded-lg bg-secondary/60 p-2 font-mono text-[11px] leading-relaxed">
                {lines.slice(0, 12).map((l, i) => (
                  <li key={i} className="truncate">{l}</li>
                ))}
                {lines.length > 12 && <li className="text-muted-foreground">… and {lines.length - 12} more</li>}
              </ul>
            )}
            {nothing && <p className="text-sm text-muted-foreground">There is nothing to throw away.</p>}
          </>
        )}

        {error && <p className="rounded-lg bg-destructive/15 px-3 py-2 text-xs text-destructive">{error}</p>}

        <div className="flex justify-end gap-2">
          <button disabled={busy} onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50">
            Cancel
          </button>
          <button
            disabled={busy || !preview || nothing}
            onClick={() => void revert()}
            className="flex items-center gap-2 rounded-lg bg-destructive px-4 py-2 text-sm font-medium text-white hover:bg-destructive/85 disabled:opacity-50"
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Throw away and revert
          </button>
        </div>
      </div>
    </div>
  );
}
