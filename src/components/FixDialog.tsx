import { Wrench } from 'lucide-react';
import { useState } from 'react';
import { lastAgentId, useAgents, type Agent } from '../agents';
import type { PrTicket } from '../api/types';
import { cn } from '../lib/utils';

interface Props {
  issue: PrTicket;
  branch?: string;
  onFix: (agent: Agent) => void;
  onClose: () => void;
}

/** Asks whether an issue reported on the PR should be fixed locally, and with which agent. */
export function FixDialog({ issue, branch, onFix, onClose }: Props) {
  const { agents, detecting } = useAgents();
  const [pick, setPick] = useState<string>(() => {
    const last = lastAgentId();
    return agents.find((a) => a.id === last)?.id ?? agents[0]?.id ?? '';
  });
  const agent = agents.find((a) => a.id === pick);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onMouseDown={onClose}>
      <div onMouseDown={(e) => e.stopPropagation()} className="w-[480px] max-w-[92vw] space-y-4 rounded-xl border border-border bg-card p-5 shadow-2xl">
        <div className="flex items-start gap-3">
          <Wrench className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div className="min-w-0">
            <h2 className="text-base font-semibold">Fix this locally?</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              The agent gets the ticket, its description and the page it was reported on, and fixes it in your checkout
              {branch ? <> on <span className="font-mono text-xs">{branch}</span></> : null}. Nothing is pushed.
            </p>
          </div>
        </div>

        <div className="rounded-lg bg-secondary/60 p-3 text-sm">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            {issue.key} · {issue.type}
          </p>
          <p className="mt-0.5 break-words">{issue.name}</p>
        </div>

        <label className="flex items-center gap-3 text-sm">
          <span className="text-muted-foreground">Agent</span>
          <select
            value={pick}
            onChange={(e) => setPick(e.target.value)}
            disabled={agents.length === 0}
            className="min-w-0 flex-1 rounded-lg border border-border bg-secondary px-2.5 py-1.5 text-sm outline-none focus:border-primary"
          >
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        {agents.length === 0 && <p className="text-xs text-muted-foreground">{detecting ? 'Looking for agents…' : 'No agent found on this machine.'}</p>}

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground">
            Cancel
          </button>
          <button
            autoFocus
            disabled={!agent}
            onClick={() => agent && onFix(agent)}
            className={cn('rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/85', !agent && 'opacity-50')}
          >
            Fix locally
          </button>
        </div>
      </div>
    </div>
  );
}
