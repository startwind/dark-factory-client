import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrent, onOpenUrl } from '@tauri-apps/plugin-deep-link';
import { open } from '@tauri-apps/plugin-dialog';
import { CheckCheck, FolderOpen, Loader2, TerminalSquare } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { newSessionId, resolveResume, promptArgs, rememberAgent, rememberRunSession, runSession, sessionArgs, useAgents, type Agent } from './agents';
import { AgentDialog } from './components/AgentDialog';
import { CompletedDialog } from './components/CompletedDialog';
import { RevertDialog } from './components/RevertDialog';
import { RevertMenu } from './components/RevertMenu';
import { AgentSwitcher } from './components/AgentSwitcher';
import { AssignDialog } from './components/AssignDialog';
import { FixDialog } from './components/FixDialog';
import { DirtyDialog } from './components/DirtyDialog';
import { TicketView } from './components/TicketView';
import { SettingsDialog } from './components/SettingsDialog';
import { Sidebar } from './components/Sidebar';
import { TerminalView } from './components/TerminalView';
import { prettyPath, ticketTarget, useStore, type Target } from './store';
import { createClient } from './api/client';
import type { Assignee, PrTicket, Run } from './api/types';
import { useSettings } from './settings';

const COMPLETED_PROMPT = 'Commit in reasonable chunks and push. Use the skill to send the rework information to the nova factory server.';
const COMMIT_OPEN_PROMPT = 'Commit in reasonable chunks and push. Do not send the rework information to the nova factory server: the increment stays open.';
const MERGE_PROMPT = ' Afterwards merge the branch into main, push main and leave main checked out.';

/** Types a message into a running agent session and submits it. */
async function sendToAgent(id: string, text: string) {
  await invoke('pty_write', { id, data: text });
  // Separate write so TUIs treat the Enter as a keypress, not part of a paste.
  setTimeout(() => void invoke('pty_write', { id, data: '\r' }), 150);
}

/** The agent counts as finished after this long without terminal output. */
const IDLE_MS = 12_000;

const CHECKOUT =
  'git fetch origin "$NOVA_BRANCH" && (git checkout "$NOVA_BRANCH" || git checkout -b "$NOVA_BRANCH" --track "origin/$NOVA_BRANCH") && (git merge --ff-only "origin/$NOVA_BRANCH" || true)';

/**
 * Arguments for starting an agent on a ticket and bookkeeping of its session. The acceptance-criteria
 * review prompt is only for the first use of a ticket; later starts continue or begin without it.
 */
async function launchArgs(run: Run, agent: Agent, dir: string): Promise<string[]> {
  const prev = runSession(run.id);
  let lost = false; // the earlier Claude conversation was never saved: treat as a first use
  if (prev?.agentId === agent.id) {
    const resume = await resolveResume(agent.id, dir, prev.sessionId);
    if (resume) return resume;
    lost = agent.id === 'claude';
  }
  const sessionId = newSessionId(agent.id);
  rememberRunSession(run.id, { agentId: agent.id, sessionId });
  return [...sessionArgs(agent.id, sessionId), ...(prev && !lost ? [] : promptArgs(agent.id, reviewPrompt(run)))];
}

function fixPrompt(issue: PrTicket, run: Run): string {
  return [
    `Fix the following issue that was reported on pull request #${run.number ?? '?'}${run.branch ? ` (branch ${run.branch})` : ''}. You are in the project checkout on that branch.`,
    '',
    `Issue: ${issue.key} (${issue.type}${issue.status ? `, ${issue.status}` : ''})`,
    `Title: ${issue.name}`,
    issue.url ? `Ticket: ${issue.url}` : '',
    issue.pageUrl ? `Reported on page: ${issue.pageUrl}` : '',
    '',
    'Description (including the marker comments):',
    issue.description?.trim() || '(none)',
    '',
    'Fix it locally with a minimal, focused change and run the relevant checks. Do not push or merge. Then summarize what you changed.',
  ]
    .filter((l, i, a) => l !== '' || a[i - 1] !== '')
    .join('\n');
}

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
  const { opened, selectedId, openTarget, projectDirs, setProjectDir, setAssignment, markCompleted, closeTarget } = useStore();
  const settings = useSettings((s) => s.settings);
  const askAgent = useStore((s) => s.askAgent);
  const agents = useAgents((s) => s.agents);
  const fixIssue = useStore((s) => s.fixIssue);
  // The sidebar asks for an agent choice (checked-out ticket without a remembered agent).
  useEffect(() => {
    if (!askAgent) return;
    setTakeOver(askAgent);
    useStore.setState({ askAgent: null });
  }, [askAgent]);
  const selected = opened.find((t) => t.id === selectedId);
  const detect = useAgents((s) => s.detect);
  const [takeOver, setTakeOver] = useState<Target | null>(null);
  // Set when the project folder has local changes that block the checkout.
  const [dirty, setDirty] = useState<{ ticket: Target; agent: Agent | null; dir: string; files: string[] } | null>(null);
  // Id of the session waiting for the "Completed" confirmation.
  const [confirmComplete, setConfirmComplete] = useState<string | null>(null);
  // Sessions whose agent is still committing/pushing: target id -> run id. They close once the agent goes quiet.
  const [completing, setCompleting] = useState<Record<string, string>>({});
  const finishCompleting = (id: string) => {
    const runId = completing[id];
    if (runId) markCompleted(runId);
    closeTarget(id);
    setCompleting(({ [id]: _, ...rest }) => rest);
  };
  const completingKey = Object.keys(completing).join('|');
  useEffect(() => {
    const ids = completingKey ? completingKey.split('|') : [];
    if (!ids.length) return;
    const timers: Record<string, ReturnType<typeof setTimeout>> = {};
    const arm = (id: string) => {
      clearTimeout(timers[id]);
      timers[id] = setTimeout(() => finishRef.current(id), IDLE_MS);
    };
    ids.forEach(arm);
    let off: (() => void) | undefined;
    let gone = false;
    void listen<{ id: string }>('pty-data', (e) => {
      if (ids.includes(e.payload.id)) arm(e.payload.id);
    }).then((u) => (gone ? u() : (off = u)));
    return () => {
      gone = true;
      off?.();
      Object.values(timers).forEach(clearTimeout);
    };
  }, [completingKey]);
  const finishRef = useRef(finishCompleting);
  finishRef.current = finishCompleting;
  // Assigning in Nova Factory failed or collides with another assignee.
  const [assign, setAssign] = useState<{ ticket: Target; agent: Agent | null; holder?: Assignee; error?: string } | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [revertDir, setRevertDir] = useState<string | null>(null);
  const [stashing, setStashing] = useState(false);
  const [stashError, setStashError] = useState<string | null>(null);

  /**
   * novafactory://review?project=<id>&run=<id> (the button in the web app's review tab):
   * find the run, then take it over like a click in the sidebar: folder, checkout, assign, agent.
   */
  async function openReviewLink(raw: string) {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      return;
    }
    if (url.protocol !== 'novafactory:' || url.hostname !== 'review') return;
    const projectId = url.searchParams.get('project');
    const runId = url.searchParams.get('run');
    if (!projectId) return;
    const client = createClient(useSettings.getState().settings);
    try {
      const reviews = await client.listReviews(projectId);
      // Without a run the link is only unambiguous if the project has exactly one review.
      const run = runId ? reviews.find((r) => r.id === runId) : reviews.length === 1 ? reviews[0] : undefined;
      if (!run) return;
      let ws = '';
      let project = projectId;
      for (const w of await client.listWorkspaces()) {
        const p = (await client.listProjects(w.id)).find((x) => x.id === projectId);
        if (p) {
          ws = w.name;
          project = p.name;
          break;
        }
      }
      const t = ticketTarget(ws, project, run);
      // Sidebar: step into the project; the run is highlighted through the opened target.
      useStore.setState({ focusProject: projectId });
      const existing = useStore.getState().opened.find((o) => o.view !== 'ticket' && o.ticket?.run.id === run.id);
      if (existing) return openTarget(existing);
      openTarget(t);
      setTakeOver(t);
    } catch {
      /* not reachable or not allowed: the sidebar shows the error on its own */
    }
  }
  const linkRef = useRef(openReviewLink);
  linkRef.current = openReviewLink;
  useEffect(() => {
    let off: (() => void) | undefined;
    let gone = false;
    // The link that launched the app, then the ones that arrive while it runs.
    void getCurrent().then((urls) => urls?.forEach((u) => void linkRef.current(u))).catch(() => {});
    void onOpenUrl((urls) => urls.forEach((u) => void linkRef.current(u))).then((u) => (gone ? u() : (off = u)));
    return () => {
      gone = true;
      off?.();
    };
  }, []);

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

  /** Hands an issue to an agent: into the ticket's running session of that agent, or a new session. */
  function fixLocally(agent: Agent) {
    if (!fixIssue) return;
    const { issue, target, dir } = fixIssue;
    const run = target.ticket!.run;
    const prompt = fixPrompt(issue, run);
    useStore.setState({ fixIssue: null });
    rememberAgent(agent.id);

    const running = opened.find((o) => o.view !== 'ticket' && o.ticket?.run.id === run.id && o.command === agent.path);
    if (running) {
      openTarget(running);
      // As one bracketed paste so the line breaks do not submit early.
      void sendToAgent(running.id, `\x1b[200~${prompt}\x1b[201~`);
      return;
    }
    const sessionId = newSessionId(agent.id);
    rememberRunSession(run.id, { agentId: agent.id, sessionId });
    openTarget({
      id: `session:${run.id}:${Date.now()}`,
      title: `${agent.name} · Fix ${issue.key}`,
      subtitle: prettyPath(dir),
      cwd: dir,
      revealable: true,
      env: { ...target.env, NOVA_AGENT: agent.id },
      command: agent.path,
      args: [...sessionArgs(agent.id, sessionId), ...promptArgs(agent.id, prompt)],
      view: 'terminal',
      ticket: target.ticket,
    });
  }

  /** Replaces a running session by one with another agent, in the same folder. */
  async function switchAgent(old: Target, agent: Agent | null) {
    const run = old.ticket!.run;
    if (agent) rememberAgent(agent.id);
    const args = agent ? await launchArgs(run, agent, old.cwd ?? '') : undefined;
    openTarget({
      ...old,
      id: `session:${run.id}:${Date.now()}`,
      title: `${agent?.name ?? 'Shell'} · ${run.title}`,
      env: { ...old.env, NOVA_AGENT: agent?.id ?? '' },
      setup: undefined,
      command: agent?.path,
      args,
    });
    closeTarget(old.id);
  }

  async function startSession(ticket: Target, agent: Agent | null, skipCheck = false, assigned = false) {
    const { run, project } = ticket.ticket!;
    // First time for this project: ask where the repository lives.
    const dir = projectDirs[run.projectId] ?? (await chooseDir(run.projectId, project));
    if (!dir) return;

    // The checkout fails on uncommitted changes: ask instead of letting it.
    if (!skipCheck && run.branch) {
      try {
        const st = await invoke<{ is_repo: boolean; branch: string; dirty: string[] }>('git_status', { dir });
        // Already on the target branch: nothing gets switched, so local changes are fine.
        if (st.dirty.length > 0 && st.branch !== run.branch) {
          setTakeOver(null);
          setStashError(null);
          setDirty({ ticket, agent, dir, files: st.dirty });
          return;
        }
      } catch {
        /* no git info: let the setup run and report for itself */
      }
    }

    // Assign the run to the token owner so it shows up in Nova Factory too.
    if (!assigned) {
      setTakeOver(null);
      if (!(await claim(ticket, agent))) return;
    }

    if (agent) rememberAgent(agent.id);
    const args = agent ? await launchArgs(run, agent, dir) : undefined;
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
      args,
      view: 'terminal',
      ticket: ticket.ticket,
    });
  }

  /** Returns true when the session may start; otherwise opens the assign dialog. */
  async function claim(ticket: Target, agent: Agent | null, takeFrom?: Assignee): Promise<boolean> {
    const run = ticket.ticket!.run;
    const meId = useSettings.getState().meId;
    // Already assigned to me (as listed): nothing to do.
    if (!takeFrom && run.assignee && meId && run.assignee.id === meId) return true;
    try {
      const res = await createClient(settings).assignRun(run.id, takeFrom?.id);
      if (res.ok) {
        if (res.assignee?.id) useSettings.getState().setMeId(res.assignee.id);
        setAssignment(run.id, { id: 'me', name: 'You' }, true);
        return true;
      }
      // The holder is me (the id I know, or the one the list showed me, which only lists my own): no question needed.
      const holder = res.currentAssignee;
      if ((meId && holder.id === meId) || (run.assignee && run.assignee.id === holder.id)) {
        useSettings.getState().setMeId(holder.id);
        setAssignment(run.id, { id: holder.id, name: holder.name }, true);
        return true;
      }
      setAssign({ ticket, agent, holder });
    } catch (e) {
      setAssign({ ticket, agent, error: String(e instanceof Error ? e.message : e) });
    }
    return false;
  }

  async function resolveAssign() {
    if (!assign) return;
    const { ticket, agent, holder } = assign;
    setAssigning(true);
    const ok = await claim(ticket, agent, holder);
    setAssigning(false);
    if (ok) {
      setAssign(null);
      await startSession(ticket, agent, true, true);
    }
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
              {selected.view !== 'ticket' && selected.ticket && (
                <AgentSwitcher agents={agents} currentPath={selected.command} onPick={(a) => switchAgent(selected, a)} />
              )}
              {selected.view !== 'ticket' && selected.ticket && selected.cwd && (
                <RevertMenu
                  canCommit={!!selected.command}
                  onRevert={() => setRevertDir(selected.cwd!)}
                  onCommitOpen={() => void sendToAgent(selected.id, COMMIT_OPEN_PROMPT)}
                />
              )}
              {completing[selected.id] ? (
                <button
                  title="Close now, without waiting for the agent"
                  onClick={() => finishCompleting(selected.id)}
                  className="flex items-center gap-1.5 rounded-lg bg-primary/60 px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/70"
                >
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Completing… close now
                </button>
              ) : selected.view !== 'ticket' && selected.command && (
                <button
                  title="Tell the agent to commit, push and send the rework information"
                  onClick={() => setConfirmComplete(selected.id)}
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
      {confirmComplete && (
        <CompletedDialog
          onConfirm={(mergeToMain) => {
            void sendToAgent(confirmComplete, COMPLETED_PROMPT + (mergeToMain ? MERGE_PROMPT : ''));
            // The view stays open while the agent commits and pushes; it closes
            // (and the entry disappears) once the agent has gone quiet.
            const done = opened.find((t) => t.id === confirmComplete)?.ticket?.run.id;
            if (done) setCompleting((c) => ({ ...c, [confirmComplete]: done }));
            setConfirmComplete(null);
          }}
          onClose={() => setConfirmComplete(null)}
        />
      )}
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
      {fixIssue && (
        <FixDialog
          issue={fixIssue.issue}
          branch={fixIssue.target.ticket?.run.branch}
          onFix={fixLocally}
          onClose={() => useStore.setState({ fixIssue: null })}
        />
      )}
      {revertDir && <RevertDialog dir={revertDir} onDone={() => setRevertDir(null)} onClose={() => setRevertDir(null)} />}
      {assign && (
        <AssignDialog
          holder={assign.holder?.name}
          error={assign.error}
          busy={assigning}
          onTakeOver={() => void resolveAssign()}
          onSkip={() => {
            const { ticket, agent } = assign;
            setAssign(null);
            void startSession(ticket, agent, true, true);
          }}
          onClose={() => setAssign(null)}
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
