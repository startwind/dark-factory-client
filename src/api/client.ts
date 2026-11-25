// Goes through Rust, so the server needs no CORS headers.
import { fetch } from '@tauri-apps/plugin-http';
import { baseUrl, type Settings } from '../settings';
import { mockApi } from './mock';
import type { NovaApi, Project, Run, Workspace } from './types';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const str = (v: unknown, fallback = ''): string => (v == null ? fallback : String(v));

/**
 * The real client. Responses are wrapped in an object keyed by what they
 * contain ({ workspaces: [...] }, { projects: [...] }, { reviews: [...] }).
 */
function realApi(settings: Settings): NovaApi {
  const base = baseUrl(settings);
  const headers = { Authorization: `Bearer ${settings.token.trim()}`, Accept: 'application/json' };

  async function get(path: string, key: string): Promise<Json[]> {
    const res = await fetch(`${base}/api/v1${path}`, { headers });
    if (res.status === 401) throw new Error('Invalid token (401)');
    if (!res.ok) throw new Error(`HTTP ${res.status} (${path})`);
    const body = (await res.json()) as Json;
    return Array.isArray(body[key]) ? body[key] : [];
  }

  return {
    async listWorkspaces() {
      const ws = (await get('/workspaces', 'workspaces')).map(
        (w): Workspace => ({ id: str(w.id), name: str(w.name), personal: Boolean(w.personal), role: str(w.role) }),
      );
      // The personal workspace first.
      return ws.sort((a, b) => Number(b.personal) - Number(a.personal));
    },
    async listProjects(workspaceId) {
      return (await get(`/workspaces/${encodeURIComponent(workspaceId)}/projects`, 'projects')).map(
        (p): Project => ({ id: str(p.id), name: str(p.name) }),
      );
    },
    async listReviews(projectId) {
      return (await get(`/projects/${encodeURIComponent(projectId)}/reviews`, 'reviews')).map((r): Run => {
        const pr = r.pullRequest as Json | null;
        const status = str(r.runStatus).toUpperCase();
        return {
          id: str(r.runId),
          projectId,
          kind: pr ? 'pull_request' : 'run',
          title: str(r.ticket?.name ?? r.ticket?.key ?? r.runId),
          number: pr?.number != null ? Number(pr.number) : undefined,
          status: status === 'FAILED' ? 'failed' : status === 'RUNNING' ? 'running' : 'in_review',
          ticketKey: r.ticket?.key,
          branch: r.branch ?? undefined,
          prUrl: pr?.url,
          description: r.ticket?.description ?? undefined,
          ticketUrl: r.ticket?.url ?? undefined,
          openedAt: r.openedAt ?? undefined,
        };
      });
    },
  };
}

/** Real API as soon as a token is set; mock data until then. */
export function createClient(settings: Settings): NovaApi {
  return settings.token.trim() ? realApi(settings) : mockApi;
}
