import { Loader2, UserCheck } from 'lucide-react';

interface Props {
  /** Somebody else holds the run. */
  holder?: string;
  error?: string | null;
  busy: boolean;
  onTakeOver: () => void;
  onSkip: () => void;
  onClose: () => void;
}

/** Assigning the run in Nova Factory failed or conflicts with another person. */
export function AssignDialog({ holder, error, busy, onTakeOver, onSkip, onClose }: Props) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onMouseDown={busy ? undefined : onClose}>
      <div onMouseDown={(e) => e.stopPropagation()} className="w-[560px] max-w-[92vw] space-y-4 rounded-xl border border-border bg-card p-5 shadow-2xl">
        <div className="flex items-start gap-3">
          <UserCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          <div>
            <h2 className="text-base font-semibold">{holder ? 'Already assigned' : 'Could not assign the ticket'}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {holder ? (
                <>This run is currently assigned to <span className="font-medium text-foreground">{holder}</span>. Take it over?</>
              ) : (
                <>{error}</>
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-nowrap items-center justify-end gap-2 whitespace-nowrap">
          <button disabled={busy} onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50">
            Cancel
          </button>
          <button disabled={busy} onClick={onSkip} className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-accent disabled:opacity-50">
            Continue without assigning
          </button>
          <button disabled={busy} onClick={onTakeOver} className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/85 disabled:opacity-50">
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {holder ? 'Take over' : 'Retry'}
          </button>
        </div>
      </div>
    </div>
  );
}
