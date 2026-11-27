// Shapes the sidebar needs, mapped from the API responses in client.ts.

export interface Workspace {
  id: string;
  name: string;
  personal: boolean;
  role: string;
}

export interface Project {
  id: string;
  name: string;
}

export type RunStatus = 'queued' | 'running' | 'success' | 'failed' | 'open' | 'merged' | 'closed' | 'in_review';

export interface Assignee {
  id: string;
  name: string;
}

export type AssignResult = { ok: true; assignee?: Assignee } | { ok: false; currentAssignee: Assignee };

/** A ticket reported on a pull request (e.g. through the Chrome extension): bugs, security issues, … */
export interface PrTicket {
  key: string;
  name: string;
  description?: string;
  url?: string;
  /** "Bug", "Security", … as the server names it. */
  type: string;
  status: string;
  createdAt?: string;
  createdBy?: Assignee;
  pageUrl?: string;
}

export interface Run {
  id: string;
  projectId: string;
  kind: 'pull_request' | 'run';
  title: string;
  /** PR number, if it is a pull request. */
  number?: number;
  status: RunStatus;
  ticketKey?: string;
  branch?: string;
  prUrl?: string;
  description?: string;
  ticketUrl?: string;
  openedAt?: string;
  /** null/undefined = unassigned. */
  assignee?: Assignee | null;
}

export interface NovaApi {
  /** GET /workspaces */
  listWorkspaces(): Promise<Workspace[]>;
  /** GET /workspaces/:id/projects */
  listProjects(workspaceId: string): Promise<Project[]>;
  /** GET /projects/:id/reviews – the "In review" runs. */
  listReviews(projectId: string): Promise<Run[]>;
  /** GET /projects/:id/pull-requests/:number/tickets – newest first. */
  listPrTickets(projectId: string, prNumber: number): Promise<PrTicket[]>;
  /**
   * POST /runs/:id/assign – assign to the token owner. If somebody else holds it
   * the server answers 409; pass that person's id as `expectedAssigneeId` to take over.
   */
  assignRun(runId: string, expectedAssigneeId?: string): Promise<AssignResult>;
  /** DELETE /runs/:id/assign – releases only the caller's own assignment. */
  unassignRun(runId: string): Promise<void>;
}
