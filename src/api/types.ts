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
}

export interface NovaApi {
  /** GET /workspaces */
  listWorkspaces(): Promise<Workspace[]>;
  /** GET /workspaces/:id/projects */
  listProjects(workspaceId: string): Promise<Project[]>;
  /** GET /projects/:id/reviews – the "In review" runs. */
  listReviews(projectId: string): Promise<Run[]>;
}
