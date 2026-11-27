import { Check, ChevronDown, Bot } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Agent } from '../agents';
import { cn } from '../lib/utils';

interface Props {
  agents: Agent[];
  /** Path of the agent running in the session (undefined = plain shell). */
  currentPath?: string;
  onPick: (agent: Agent | null) => void;
}

/** Header dropdown to restart the session with another agent. */
export function AgentSwitcher({ agents, currentPath, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const current = agents.find((a) => a.path === currentPath);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [open]);

  const item = (key: string, label: string, active: boolean, pick: () => void) => (
    <button
      key={key}
      onClick={() => {
        setOpen(false);
        if (!active) pick();
      }}
      className={cn('flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs hover:bg-accent', active && 'text-foreground')}
    >
      <Check className={cn('h-3.5 w-3.5 shrink-0', active ? 'opacity-100' : 'opacity-0')} />
      {label}
    </button>
  );

  return (
    <div ref={box} className="relative">
      <button
        title="Change agent"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <Bot className="h-3.5 w-3.5" />
        {current?.name ?? 'Shell'}
        <ChevronDown className="h-3 w-3" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-1 w-48 rounded-lg border border-border bg-secondary p-1 shadow-xl">
          <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/70">Change agent</p>
          {agents.map((a) => item(a.id, a.name, a.path === currentPath, () => onPick(a)))}
          {item('shell', 'Only shell', !currentPath, () => onPick(null))}
        </div>
      )}
    </div>
  );
}
