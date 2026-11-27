import type { NovaApi, Project, Run, Workspace } from './types';

const WORKSPACES: Workspace[] = [
  { id: 'ws-me', name: 'Nils Langner', personal: true, role: 'owner' },
  { id: 'ws-webpros', name: 'WebPros', personal: false, role: 'admin' },
];

const PROJECTS: Record<string, Project[]> = {
  'ws-me': [
    { id: 'p-claudette', name: 'claudette' },
    { id: 'p-blog', name: 'blog' },
  ],
  'ws-webpros': [
    { id: 'p-plesk', name: 'plesk-obsidian' },
    { id: 'p-cpanel', name: 'cpanel-ui' },
    { id: 'p-nova', name: 'nova-factory-cli' },
  ],
};

const RUNS: Record<string, Run[]> = {
  'p-plesk': [
    { id: 'r1', projectId: 'p-plesk', kind: 'pull_request', number: 482, title: 'Fix DNS zone import for IDN domains', status: 'open' },
    { id: 'r2', projectId: 'p-plesk', kind: 'run', title: 'Implement PLESK-9921 backup retention', status: 'running' },
    { id: 'r3', projectId: 'p-plesk', kind: 'pull_request', number: 479, title: 'Upgrade symfony/process', status: 'merged' },
  ],
  'p-cpanel': [
    { id: 'r4', projectId: 'p-cpanel', kind: 'run', title: 'CP-1204 dark mode tokens', status: 'failed' },
    { id: 'r5', projectId: 'p-cpanel', kind: 'pull_request', number: 88, title: 'Accessible file manager table', status: 'open' },
  ],
  'p-nova': [
    { id: 'r6', projectId: 'p-nova', kind: 'run', title: 'Workspace sidebar', status: 'in_review' },
    { id: 'r7', projectId: 'p-nova', kind: 'run', title: 'Terminal copy & paste', status: 'success' },
  ],
  'p-claudette': [{ id: 'r8', projectId: 'p-claudette', kind: 'pull_request', number: 12, title: 'Design systems for apps', status: 'closed' }],
  'p-blog': [],
};

const DESC = `## Goal
Example ticket from the mock data.

## Acceptance criteria
- [ ] First criterion
- [ ] Second criterion

## Technical notes
See \`src/\` for the affected files.`;

for (const runs of Object.values(RUNS)) {
  for (const r of runs) {
    r.description = DESC;
    r.ticketKey = `startwind/demo#${r.id.slice(1)}`;
    r.branch = `${r.id.slice(1)}-${r.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30)}`;
    r.openedAt = new Date(Date.now() - 3600_000 * Number(r.id.slice(1))).toISOString();
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const mockApi: NovaApi = {
  async listWorkspaces() {
    await wait(300);
    return WORKSPACES;
  },
  async listProjects(workspaceId) {
    await wait(250);
    return PROJECTS[workspaceId] ?? [];
  },
  async listPrTickets() {
    await wait(250);
    return [
      { key: 'demo#150', name: 'Button is cut off', type: 'Bug', status: 'Open', createdAt: new Date().toISOString(), createdBy: { id: 'u1', name: 'Nils' } },
      { key: 'demo#149', name: 'Token is shown in the URL', type: 'Security', status: 'Open', createdAt: new Date(Date.now() - 86400_000).toISOString(), createdBy: { id: 'u1', name: 'Nils' } },
    ];
  },
  async assignRun() {
    await wait(200);
    return { ok: true };
  },
  async unassignRun() {
    await wait(200);
  },
  async listReviews(projectId) {
    await wait(250);
    return RUNS[projectId] ?? [];
  },
};
