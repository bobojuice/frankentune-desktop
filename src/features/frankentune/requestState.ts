import type { FrankentuneRequest } from './types';

export type RequestTone = 'good' | 'warn' | 'fade';

/** Status label for request rows (normalized with Frankentune Phone UI). */
export function requestStateLabel(state: string): string {
  switch (state.toLowerCase()) {
    case 'already_in_library':
    case 'filed':
      return 'In library';
    case 'blocked':
      return 'Blocked';
    case 'cancelled':
      return 'Cancelled';
    case 'downloading':
      return 'Downloading';
    case 'failed':
      return "Couldn't find";
    case 'needs_you':
      return 'Needs you';
    case 'queued':
    case 'requested':
    case 'wanted':
      return 'Waiting in line';
    case 'sending':
      return 'Getting…';
    case 'waiting_for_matcher':
      return 'Checking files';
    case 'watching':
      return 'Watching Soulseek';
    default:
      return state.replace(/_/g, ' ');
  }
}

/** Status label for Get buttons / album & track cards (normalized with Phone UI). */
export function requestButtonLabel(state: string): string {
  switch (state.toLowerCase()) {
    case 'already_in_library':
    case 'filed':
      return 'In library';
    case 'blocked':
      return 'Blocked';
    case 'downloading':
      return 'Downloading';
    case 'failed':
      return 'Retry';
    case 'needs_you':
      return 'Needs you';
    case 'sending':
      return 'Getting…';
    case 'waiting_for_matcher':
      return 'Checking files';
    case 'watching':
      return 'Watching Soulseek';
    case 'queued':
    case 'requested':
    case 'wanted':
      return 'On the way';
    default:
      return 'On the way';
  }
}

export function requestStateTone(state: string): RequestTone {
  switch (state.toLowerCase()) {
    case 'already_in_library':
    case 'downloading':
    case 'filed':
    case 'waiting_for_matcher':
      return 'good';
    case 'blocked':
    case 'failed':
    case 'needs_you':
      return 'warn';
    default:
      return 'fade';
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
