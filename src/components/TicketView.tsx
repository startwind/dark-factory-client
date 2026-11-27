import { open } from '@tauri-apps/plugin-shell';
import { ExternalLink, GitBranch, GitPullRequest, SquareTerminal, UserMinus, X } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { createClient } from '../api/client';
import type { RunStatus } from '../api/types';
import { useSettings } from '../settings';
import { cn } from '../lib/utils';
import { useStore, type Target } from '../store';

const STATUS: Record<RunStatus, { label: string; cls: string }> = {
  queued: { label: 'Queued', cls: 'bg-secondary text-muted-foreground' },
  running: { label: 'Running', cls: 'bg-primary/15 text-primary' },
  success: { label: 'Succeeded', cls: 'bg-emerald-500/15 text-emerald-400' },
  failed: { label: 'Failed', cls: 'bg-destructive/15 text-destructive' },
  open: { label: 'Open', cls: 'bg-emerald-500/15 text-emerald-400' },
  merged: { label: 'Merged', cls: 'bg-violet-500/15 text-violet-400' },
  closed: { label: 'Closed', cls: 'bg-secondary text-muted-foreground' },
  in_review: { label: 'In review', cls: 'bg-amber-500/15 text-amber-400' },
};

function Link({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <button onClick={() => void open(href)} className="inline-flex items-center gap-1.5 text-primary hover:underline">
      {children}
      <ExternalLink className="h-3 w-3" />
    </button>
  );
}

export function TicketView({ target, onTakeOver }: { target: Target; onTakeOver: () => void }) {
  const { opened, openTarget, closeTarget, assignments, setAssignment } = useStore();
  const settings = useSettings((s) => s.settings);
  const t = target.ticket;
  if (!t) return null;
  const { run } = t;
  const status = STATUS[run.status];
  const local = assignments[run.id];
  const assignee = local ? local.assignee : run.assignee;
  const mine = local?.mine ?? false;
  const release = async () => {
    try {
      await createClient(settings).unassignRun(run.id);
      setAssignment(run.id, null, false);
    } catch {
      /* stays assigned; the next refresh shows the real state */
    }
  };
  const sessions = opened.filter((o) => o.view !== 'ticket' && o.ticket?.run.id === run.id);

  return (
    <div className="absolute inset-0 flex flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-8 pb-24 pt-6">
        <div className="mx-auto max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {run.ticketKey && (run.ticketUrl ? <Link href={run.ticketUrl}>{run.ticketKey}</Link> : <span className="text-muted-foreground">{run.ticketKey}</span>)}
            <span className={cn('rounded-full px-2 py-0.5 font-medium', status.cls)}>{status.label}</span>
          </div>

          <h1 className="mt-2 text-2xl font-semibold leading-snug">{run.title}</h1>

          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-lg bg-secondary/50 p-4 text-sm">
            <dt className="text-muted-foreground">Project</dt>
            <dd>{t.workspace} › {t.project}</dd>
            {run.branch && (
              <>
                <dt className="text-muted-foreground">Branch</dt>
                <dd className="flex items-center gap-1.5 font-mono text-xs"><GitBranch className="h-3.5 w-3.5 shrink-0" />{run.branch}</dd>
              </>
            )}
            {run.prUrl && (
              <>
                <dt className="text-muted-foreground">Pull Request</dt>
                <dd><Link href={run.prUrl}><GitPullRequest className="h-3.5 w-3.5" />#{run.number}</Link></dd>
              </>
            )}
            {run.openedAt && (
              <>
                <dt className="text-muted-foreground">In review since</dt>
                <dd>{new Date(run.openedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</dd>
              </>
            )}
            <dt className="text-muted-foreground">Assignee</dt>
            <dd className="flex items-center gap-2">
              {assignee ? assignee.name : <span className="text-muted-foreground">Unassigned</span>}
              {assignee && mine && (
                <button onClick={() => void release()} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground">
                  <UserMinus className="h-3 w-3" />Release
                </button>
              )}
            </dd>
            <dt className="text-muted-foreground">Run ID</dt>
            <dd className="font-mono text-xs text-muted-foreground">{run.id}</dd>
          </dl>

          {sessions.length > 0 && (
            <div className="mt-5">
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/70">Open sessions</p>
              <div className="space-y-1">
                {sessions.map((s) => (
                  <div key={s.id} className="flex items-center gap-1 rounded-lg bg-secondary/50 pr-1 text-sm">
                    <button onClick={() => openTarget(s)} className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left hover:text-primary">
                      <SquareTerminal className="h-4 w-4 shrink-0" />
                      <span className="truncate">{s.title}</span>
                    </button>
                    <button title="Stop" onClick={() => closeTarget(s.id)} className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-destructive">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="nf-prose mt-6 border-t border-border pt-2">
            {run.description ? (
              <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: ({ href, children }) => <a href={href} onClick={(e) => { e.preventDefault(); if (href) void open(href); }}>{children}</a> }}>
                {run.description}
              </ReactMarkdown>
            ) : (
              <p className="text-muted-foreground">No description.</p>
            )}
          </div>
        </div>
      </div>

      <div className="pointer-events-none absolute bottom-0 right-0 p-5">
        <button
          onClick={onTakeOver}
          className="pointer-events-auto rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground shadow-lg hover:bg-primary/85"
        >
          Take over ticket
        </button>
      </div>
    </div>
  );
}
