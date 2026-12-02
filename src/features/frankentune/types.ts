export type SearchTab = 'deezer' | 'popular' | 'discovery' | 'discogs';
export type SearchEntityType = 'album' | 'track' | 'artist';
export type DislikeKind = 'track' | 'album' | 'artist';

export interface FrankentuneSession {
  admin: boolean;
  token: string;
  username: string;
}

export interface LibraryBadge {
  in_library?: boolean;
  partial?: boolean;
  owned_tracks?: number;
  total_tracks?: number;
  navidrome_album_id?: string | null;
  navidrome_artist_id?: string | null;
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
