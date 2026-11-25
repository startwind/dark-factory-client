import { Loader2, SquareTerminal, X } from 'lucide-react';
import { useState } from 'react';
import { lastAgentId, useAgents, type Agent } from '../agents';
import { cn } from '../lib/utils';
import { prettyPath } from '../store';

interface Props {
  /** Chosen checkout of the project; undefined until the first time. */
  dir?: string;
  branch?: string;
  onChangeDir: () => void;
  onPick: (agent: Agent | null) => void;
  onClose: () => void;
}

/** "Which agent?" – lists what was detected at app start, plus a plain shell. */
export function AgentDialog({ dir, branch, onChangeDir, onPick, onClose }: Props) {
  const { agents, detecting } = useAgents();
  const [selected, setSelected] = useState<string | null>(() => {
    const last = lastAgentId();
    return agents.find((a) => a.id === last)?.id ?? agents[0]?.id ?? null;
  });

  const picked = agents.find((a) => a.id === selected) ?? null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onMouseDown={onClose}>
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="w-[420px] max-w-[92vw] space-y-4 rounded-xl border border-border bg-card p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Which agent?</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        {detecting && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Looking for installed agents…
          </p>
        )}

        <div className="space-y-1.5">
          {agents.map((a) => (
            <button
              key={a.id}
              autoFocus={a.id === selected}
              onClick={() => setSelected(a.id)}
              onDoubleClick={() => onPick(a)}
              className={cn(
                'flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left text-sm',
                selected === a.id ? 'border-primary bg-accent' : 'border-border hover:bg-accent/50',
              )}
            >
              <SquareTerminal className="h-4 w-4 shrink-0 text-primary" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{a.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{a.path}</span>
              </span>
            </button>
          ))}
          {!detecting && agents.length === 0 && (
            <p className="rounded-lg bg-secondary px-3 py-2 text-xs text-muted-foreground">
              No agent found (looked for: claude, codex, gemini, opencode, aider, amp, cursor-agent). You can
              still open a plain shell.
            </p>
          )}
        </div>

        <p className="text-xs text-muted-foreground">
          {dir ? (
            <>
              The terminal opens in <span className="font-mono">{prettyPath(dir)}</span>
              {branch && <> and checks out <span className="font-mono">{branch}</span></>}.{' '}
              <button onClick={onChangeDir} className="text-primary hover:underline">Change</button>
            </>
          ) : (
            <>On start you pick the project's local directory{branch && <>; <span className="font-mono">{branch}</span> is checked out there</>}.</>
          )}
        </p>

        <div className="flex justify-between gap-2">
          <button onClick={() => onPick(null)} className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground">
            Shell only
          </button>
          <div className="flex gap-2">
            <button onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground">
              Cancel
            </button>
            <button
              disabled={!picked}
              onClick={() => picked && onPick(picked)}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/85 disabled:opacity-50"
            >
              Start
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
