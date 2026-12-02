import type { FrankentuneRequest } from './types';

export function requestStateLabel(state: string): string {
  switch (state.toLowerCase()) {
    case 'already_in_library':
      return 'In library';
    case 'blocked':
      return 'Blocked';
    case 'cancelled':
      return 'Cancelled';
    case 'downloading':
      return 'Downloading';
    case 'failed':
      return 'Retry';
    case 'filed':
      return 'Filed';
    case 'needs_you':
      return 'Needs review';
    case 'queued':
      return 'Queued';
    case 'requested':
      return 'Requested';
    case 'sending':
      return 'Sending…';
    case 'waiting_for_matcher':
      return 'Checking';
    case 'wanted':
      return 'Wanted';
    default:
      return state.replace(/_/g, ' ');
  }
}

export function isRequestLocked(state?: string | null): boolean {
  if (!state) return false;
  const s = state.toLowerCase();
  return s !== 'failed' && s !== 'cancelled';
}

export function requestKey(source: string, kind: string, sourceId: string | number): string {
  return `${source}:${kind}:${String(sourceId)}`;
}

export function buildRequestStateMap(requests: FrankentuneRequest[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const req of requests) {
    if (!req.source_id || req.state === 'cancelled') continue;
    const key = requestKey(req.source, req.kind, req.source_id);
    if (!map[key]) {
      map[key] = req.state;
    }
  }
  return map;
}
