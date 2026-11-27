import { CheckCheck } from 'lucide-react';
import { useState } from 'react';

interface Props {
  onConfirm: (mergeToMain: boolean) => void;
  onClose: () => void;
}

/** Confirms the "Completed" action and explains what the agent will do. */
export function CompletedDialog({ onConfirm, onClose }: Props) {
  const [merge, setMerge] = useState(true);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onMouseDown={onClose}>
      <div onMouseDown={(e) => e.stopPropagation()} className="w-[440px] max-w-[92vw] space-y-4 rounded-xl border border-border bg-card p-5 shadow-2xl">
        <div className="flex items-start gap-3">
          <CheckCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div>
            <h2 className="text-base font-semibold">Mark this ticket as completed?</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              The agent will commit your changes in reasonable chunks, push the branch and send the rework information to the Nova Factory server.
            </p>
          </div>
        </div>
        <label className="flex cursor-pointer items-center gap-2 pl-8 text-sm">
          <input type="checkbox" checked={merge} onChange={(e) => setMerge(e.target.checked)} className="h-4 w-4 accent-[hsl(var(--primary))]" />
          Also merge into <span className="font-mono text-xs">main</span>
        </label>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground">
            Cancel
          </button>
          <button autoFocus onClick={() => onConfirm(merge)} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/85">
            Yes, complete
          </button>
        </div>
      </div>
    </div>
  );
}
