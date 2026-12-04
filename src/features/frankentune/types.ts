export type SearchTab = 'deezer' | 'popular' | 'discovery' | 'discogs';
export type SearchEntityType = 'album' | 'track' | 'artist';
export type DislikeKind = 'track' | 'album' | 'artist';

export interface FrankentuneSession {
  admin: boolean;
  token: string;
  username: string;
}

export type LibraryState = 'in_library' | 'partial' | 'not_in_library';

export interface LibraryBadge {
  in_library?: LibraryState | boolean;
  partial?: boolean;
  owned_tracks?: number;
  total_tracks?: number;
  tracks_have?: number;
  tracks_total?: number;
  navidrome_album_id?: string | null;
  navidrome_artist_id?: string | null;
}

export function isInLibrary(item?: LibraryBadge | null): boolean {
  if (!item) return false;
  return item.in_library === 'in_library' || item.in_library === true;
}

export function isPartialLibrary(item?: LibraryBadge | null): boolean {
  if (!item || isInLibrary(item)) return false;
  return item.in_library === 'partial' || Boolean(item.partial);
}

export function getOwnedTracks(item?: LibraryBadge | null): number | undefined {
  return item?.owned_tracks ?? item?.tracks_have;
}

export function getTotalTracks(item?: LibraryBadge | null): number | undefined {
  return item?.total_tracks ?? item?.tracks_total;
}

export interface CatalogSearchItem extends LibraryBadge {
  id: string | number;
  title?: string;
  name?: string;
  artist?: string;
  artist_id?: number;
  album?: string;
  cover?: string;
  release_date?: string;
  record_type?: string;
  nb_tracks?: number;
  year?: string | number;
  source?: string;
  listens?: number | null;
  fans?: number | null;
  preview?: string | null;
}

export interface FrankentuneRequest {
  id: number;
  kind: 'album' | 'track';
  source: string;
  source_id: string;
  artist: string;
  album: string;
  title?: string;
  state: string;
  created_by: string;
  created_at: string;
  updated_at?: string;
  last_note?: string;
  mode?: string;
}

export interface InboxItem {
  id: number;
  request_id?: number;
  kind: string;
  prompt: string;
  options?: string[];
  state: string;
  created_at: string;
}

export interface FollowSettings {
  auto_get?: boolean;
  include_singles?: boolean;
  include_eps?: boolean;
  include_live?: boolean;
  include_compilations?: boolean;
  include_remixes?: boolean;
}

export interface FollowArtist {
  artist_id: number;
  artist_name: string;
  picture?: string;
  followed_at: string;
  last_checked?: string | null;
  last_error?: string | null;
  settings: FollowSettings | null;
  effective: FollowSettings;
}

export interface FollowSuggestion {
  artist_id: number;
  album_id: number;
  title: string;
  release_date?: string | null;
  record_type?: string | null;
  state: 'suggested' | 'requested' | 'dismissed';
  request_id?: number | null;
  created: string;
}

export interface PlaybackDislikes {
  track: string[];
  album: string[];
  artist: string[];
}

export interface FrankentuneRole {
  admin: boolean;
  username?: string;
  checked_at?: string;
}

export type FollowMode = 'all' | 'new';
export type MonitorStatus = 'active' | 'paused';

export interface FollowApproval {
  id: number;
  artist_id: number;
  artist_name: string;
  likers: number;
  picture?: string;
  state: 'pending' | 'dismissed';
}

export interface FollowHousehold {
  mode: FollowMode;
  settings: FollowSettings & {
    what?: 'new_only' | 'everything_missing';
    types?: Record<string, boolean>;
  };
}

export interface FollowMonitor {
  id: number;
  artist_id: number;
  artist_name: string;
  likers: number;
  mode: FollowMode;
  picture?: string;
  status: MonitorStatus;
  settings: FollowSettings | null;
  effective: FollowSettings;
}
