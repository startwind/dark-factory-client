import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { CheckCheck, FolderOpen, TerminalSquare } from 'lucide-react';
import { useEffect, useState } from 'react';
import { promptArgs, rememberAgent, useAgents, type Agent } from './agents';
import { AgentDialog } from './components/AgentDialog';
import { DirtyDialog } from './components/DirtyDialog';
import { TicketView } from './components/TicketView';
import { SettingsDialog } from './components/SettingsDialog';
import { Sidebar } from './components/Sidebar';
import { TerminalView } from './components/TerminalView';
import { prettyPath, useStore, type Target } from './store';
import type { Run } from './api/types';

const COMPLETED_PROMPT = 'Commit in reasonable chunks and push. Use the skill to send the rework information to the nova factory server.';

/** Types a message into a running agent session and submits it. */
async function sendToAgent(id: string, text: string) {
  await invoke('pty_write', { id, data: text });
  // Separate write so TUIs treat the Enter as a keypress, not part of a paste.
  setTimeout(() => void invoke('pty_write', { id, data: '\r' }), 150);
}

const CHECKOUT =
  'git fetch origin "$NOVA_BRANCH" && (git checkout "$NOVA_BRANCH" || git checkout -b "$NOVA_BRANCH" --track "origin/$NOVA_BRANCH") && (git merge --ff-only "origin/$NOVA_BRANCH" || true)';

function reviewPrompt(run: Run): string {
  return [
    'Check the checked-out branch against the ticket and tell us whether the acceptance criteria are met.',
    '',
    `Ticket: ${run.ticketKey ?? 'n/a'}${run.ticketUrl ? ` (${run.ticketUrl})` : ''}`,
    `Title: ${run.title}`,
    run.prUrl ? `Pull request: ${run.prUrl}` : '',
    `Branch: ${run.branch ?? 'n/a'}`,
    '',
    'Ticket description:',
    run.description || '(none)',
    '',
    'Compare the branch with its base branch, go through each acceptance criterion one by one, and report for each whether it is met, partially met or not met, with the evidence (files/lines). End with an overall verdict.',
  ]
    .filter((l, i, a) => l !== '' || a[i - 1] !== '')
    .join('\n');
}

export function App() {
  const { opened, selectedId, openTarget, projectDirs, setProjectDir } = useStore();
  const selected = opened.find((t) => t.id === selectedId);
  const detect = useAgents((s) => s.detect);
  const [takeOver, setTakeOver] = useState<Target | null>(null);
  // Set when the project folder has local changes that block the checkout.
  const [dirty, setDirty] = useState<{ ticket: Target; agent: Agent | null; dir: string; files: string[] } | null>(null);
  const [stashing, setStashing] = useState(false);
  const [stashError, setStashError] = useState<string | null>(null);

  // Find the installed agent CLIs once, at app start.
  useEffect(() => {
    void detect();
  }, [detect]);

  /** Opens a terminal for the ticket in /tmp, running the chosen agent (or a plain shell). */
  async function chooseDir(projectId: string, projectName: string): Promise<string | null> {
    const dir = await open({ directory: true, multiple: false, title: `Local checkout of ${projectName}` });
    if (typeof dir !== 'string') return null;
    setProjectDir(projectId, dir);
    return dir;
  }

  async function startSession(ticket: Target, agent: Agent | null, skipCheck = false) {
    const { run, project } = ticket.ticket!;
    // First time for this project: ask where the repository lives.
    const dir = projectDirs[run.projectId] ?? (await chooseDir(run.projectId, project));
    if (!dir) return;

    // The checkout fails on uncommitted changes: ask instead of letting it.
    if (!skipCheck && run.branch) {
      try {
        const st = await invoke<{ is_repo: boolean; dirty: string[] }>('git_status', { dir });
        if (st.dirty.length > 0) {
          setTakeOver(null);
          setStashError(null);
          setDirty({ ticket, agent, dir, files: st.dirty });
          return;
        }
      } catch {
        /* no git info: let the setup run and report for itself */
      }
    }

    if (agent) rememberAgent(agent.id);
    setTakeOver(null);
    openTarget({
      id: `session:${run.id}:${Date.now()}`,
      title: `${agent?.name ?? 'Shell'} · ${ticket.title}`,
      subtitle: prettyPath(dir),
      cwd: dir,
      revealable: true,
      env: { ...ticket.env, NOVA_AGENT: agent?.id ?? '' },
      setup: run.branch ? CHECKOUT : undefined,
      command: agent?.path,
      args: agent ? promptArgs(agent.id, reviewPrompt(run)) : undefined,
      view: 'terminal',
      ticket: ticket.ticket,
    });
  }

  async function stashAndContinue() {
    if (!dirty) return;
    setStashing(true);
    setStashError(null);
    try {
      await invoke('git_stash', { dir: dirty.dir });
      const { ticket, agent } = dirty;
      setDirty(null);
      await startSession(ticket, agent, true);
    } catch (e) {
      setStashError(String(e));
    } finally {
      setStashing(false);
    }
  }

  /** A plain shell in the project folder so the user can clean up, then come back. */
  function openCleanupShell() {
    if (!dirty) return;
    const { ticket, dir } = dirty;
    const { run, project } = ticket.ticket!;
    setDirty(null);
    openTarget({
      id: `cleanup:${run.projectId}:${Date.now()}`,
      title: `Clean up · ${project}`,
      subtitle: prettyPath(dir),
      cwd: dir,
      revealable: true,
      env: ticket.env,
      setup: 'git status',
      view: 'terminal',
      ticket: ticket.ticket,
    });
  }

  return (
    <div className="flex h-full bg-background text-foreground">
      <Sidebar />

      <main className="m-2.5 flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl bg-card">
        <header
          data-tauri-drag-region
          className="flex h-12 shrink-0 select-none items-center justify-between gap-3 border-b border-border px-4"
        >
          {selected ? (
            <>
              <div data-tauri-drag-region className="flex min-w-0 items-center gap-2 text-sm">
                <TerminalSquare className="h-4 w-4 shrink-0 text-primary" />
                <span className="truncate font-medium">{selected.title}</span>
                <span className="truncate text-xs text-muted-foreground">{selected.subtitle}</span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
              {selected.view !== 'ticket' && selected.command && (
                <button
                  title="Tell the agent to commit, push and send the rework information"
                  onClick={() => void sendToAgent(selected.id, COMPLETED_PROMPT)}
                  className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/85"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Completed
                </button>
              )}
              {selected.revealable && selected.cwd && (
                <button
                  title="Reveal in Finder"
                  onClick={() => void invoke('open_path', { path: selected.cwd })}
                  className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <FolderOpen className="h-4 w-4" />
                </button>
              )}
              </div>
            </>
          ) : (
            <span data-tauri-drag-region className="text-sm text-muted-foreground">
              Nova Factory
            </span>
          )}
        </header>

        <div className="relative min-h-0 flex-1 p-3">
          {opened
            .filter((t) => t.view !== 'ticket')
            .map((t) => (
              <TerminalView key={t.id} id={t.id} cwd={t.cwd} env={t.env} command={t.command} args={t.args} setup={t.setup} active={t.id === selectedId} />
            ))}
          {selected?.view === 'ticket' && <TicketView key={selected.id} target={selected} onTakeOver={() => setTakeOver(selected)} />}
          {!selected && (
            <div className="flex h-full select-none flex-col items-center justify-center gap-2 text-muted-foreground">
              <TerminalSquare className="h-8 w-8" />
              <p className="text-sm">Select a pull request on the left.</p>
            </div>
          )}
        </div>
      </main>

      <SettingsDialog />
      {dirty && (
        <DirtyDialog
          dir={prettyPath(dirty.dir)}
          branch={dirty.ticket.ticket!.run.branch}
          files={dirty.files}
          busy={stashing}
          error={stashError}
          onStash={() => void stashAndContinue()}
          onCleanup={openCleanupShell}
          onClose={() => setDirty(null)}
        />
      )}
      {takeOver && <AgentDialog
          dir={projectDirs[takeOver.ticket!.run.projectId]}
          branch={takeOver.ticket!.run.branch}
          onChangeDir={() => void chooseDir(takeOver.ticket!.run.projectId, takeOver.ticket!.project)}
          onPick={(a) => void startSession(takeOver, a)}
          onClose={() => setTakeOver(null)} />}
    </div>
  );
}
