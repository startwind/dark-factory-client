import { ChevronDown, GitCommitHorizontal, Undo2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface Props {
  onRevert: () => void;
  onCommitOpen: () => void;
  /** Without an agent in the session there is nobody to commit. */
  canCommit: boolean;
}

/** "Revert" dropdown next to "Completed". */
export function RevertMenu({ onRevert, onCommitOpen, canCommit }: Props) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <Undo2 className="h-3.5 w-3.5" />
        Revert
        <ChevronDown className="h-3 w-3" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-1 w-72 rounded-lg border border-border bg-secondary p-1 shadow-xl">
          <button
            onClick={() => {
              setOpen(false);
              onRevert();
            }}
            className="flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left hover:bg-accent"
          >
            <Undo2 className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            <span>
              <span className="block text-xs font-medium">Revert changes</span>
              <span className="block text-[11px] text-muted-foreground">Throw the work away. Shows how much first.</span>
            </span>
          </button>
          <button
            disabled={!canCommit}
            onClick={() => {
              setOpen(false);
              onCommitOpen();
            }}
            className="flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left hover:bg-accent disabled:opacity-40 disabled:hover:bg-transparent"
          >
            <GitCommitHorizontal className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <span>
              <span className="block text-xs font-medium">Commit and leave increment open</span>
              <span className="block text-[11px] text-muted-foreground">Agent commits and pushes; no rework info is sent.</span>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
