import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router';
import { Check, Download, Play, RefreshCw, Search, Square, UserPlus, UserMinus, X } from 'lucide-react';
import { showToast } from '@/lib/dom/toast';
import {
  checkEngineHealth,
  FrankentuneError,
  frankentuneFetch,
  getEngineUrl,
  setEngineUrl,
} from '../api';
import { useFrankentuneDislikesStore } from '../dislikesStore';
import {
  buildRequestStateMap,
  isRequestLocked,
  requestButtonLabel,
  requestKey,
  requestStateLabel,
  requestStateTone,
} from '../requestState';
import AdminTabPanel from '../components/AdminTabPanel';
import AlbumPreviewModal from '../components/AlbumPreviewModal';
import ArtistCatalogSection from '../components/ArtistCatalogSection';
import PreviewWaveform from '../components/PreviewWaveform';
import {
  getOwnedTracks,
  isInLibrary,
  isPartialLibrary,
  type CatalogSearchItem,
  type FollowArtist,
  type FollowSuggestion,
  type FrankentuneRequest,
  type FrankentuneRole,
  type InboxItem,
  type SearchEntityType,
  type SearchTab,
} from '../types';
import './FrankentunePage.css';

type PageTab = 'search' | 'requests' | 'soulseek' | 'follows' | 'admin';

const WAITING_STATES = new Set(['wanted', 'queued', 'sending', 'downloading', 'waiting_for_matcher']);
const DONE_STATES = new Set(['filed', 'already_in_library']);
const MISSED_STATES = new Set(['failed', 'blocked', 'cancelled']);

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;

function isRecentRelease(releaseDate?: string | null): boolean {
  if (!releaseDate) return false;
  const parsed = Date.parse(releaseDate);
  if (Number.isNaN(parsed)) return false;
  const age = Date.now() - parsed;
  return age >= 0 && age <= NINETY_DAYS_MS;
}

export default function FrankentunePage() {
  const [searchParams] = useSearchParams();
  const initialQ = searchParams.get('q') ?? '';
  const [pageTab, setPageTab] = useState<PageTab>('search');
  const [engineInput, setEngineInput] = useState(() => getEngineUrl());
  const [health, setHealth] = useState<{ ok: boolean; version?: string; error?: string } | null>(null);

  // Search & Get state
  const [searchTab, setSearchTab] = useState<SearchTab>('deezer');
  const [entityType, setEntityType] = useState<SearchEntityType>('album');
  const [query, setQuery] = useState(initialQ);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<CatalogSearchItem[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [requestStates, setRequestStates] = useState<Record<string, string>>({});
  const [selectedAlbum, setSelectedAlbum] = useState<CatalogSearchItem | null>(null);
  const [selectedArtistName, setSelectedArtistName] = useState<string | null>(null);
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
  const [trackPreviewProgress, setTrackPreviewProgress] = useState<{ current: number; duration: number }>({
    current: 0,
    duration: 30,
  });
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  // Role & Requests & Inbox state
  const [role, setRole] = useState<FrankentuneRole>({ admin: false });
  const [requestScope, setRequestScope] = useState<'all' | 'mine'>('all');
  const [requests, setRequests] = useState<FrankentuneRequest[]>([]);
  const [inbox, setInbox] = useState<InboxItem[]>([]);
  const [loadingReqs, setLoadingReqs] = useState(false);

  // Follows state
  const [follows, setFollows] = useState<FollowArtist[]>([]);
  const [suggestions, setSuggestions] = useState<FollowSuggestion[]>([]);
  const [loadingFollows, setLoadingFollows] = useState(false);

  const loadDislikes = useFrankentuneDislikesStore(s => s.loadDislikes);

  const refreshHealth = useCallback(async () => {
    const res = await checkEngineHealth();
    setHealth(res);
  }, []);

  const loadRequestsAndInbox = useCallback(async (scope: 'all' | 'mine' = requestScope, isAdminUser = role.admin) => {
    setLoadingReqs(true);
    try {
      const reqPath = isAdminUser && scope === 'all' ? '/requests?scope=all&limit=200' : '/requests?limit=200';
      const [reqs, inb] = await Promise.all([
        frankentuneFetch<FrankentuneRequest[]>(reqPath),
        frankentuneFetch<InboxItem[]>('/inbox').catch(() => []),
      ]);
      const list = Array.isArray(reqs) ? reqs : [];
      setRequests(list);
      setRequestStates(prev => ({ ...buildRequestStateMap(list), ...prev }));
      setInbox(Array.isArray(inb) ? inb : []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load requests', 3000, 'error');
    } finally {
      setLoadingReqs(false);
    }
  }, [requestScope, role.admin]);

  const loadFollows = useCallback(async () => {
    setLoadingFollows(true);
    try {
      const [fList, sList] = await Promise.all([
        frankentuneFetch<FollowArtist[]>('/follows'),
        frankentuneFetch<FollowSuggestion[]>('/follows/suggestions'),
      ]);
      setFollows(Array.isArray(fList) ? fList : []);
      setSuggestions(Array.isArray(sList) ? sList : []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load follows', 3000, 'error');
    } finally {
      setLoadingFollows(false);
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
    void loadDislikes();
    frankentuneFetch<FrankentuneRole>('/me')
      .then(me => {
        const nextRole: FrankentuneRole = {
          admin: Boolean(me?.admin),
          username: me?.username,
          checked_at: me?.checked_at,
        };
        setRole(nextRole);
        const reqPath = nextRole.admin ? '/requests?scope=all&limit=200' : '/requests?limit=200';
        return frankentuneFetch<FrankentuneRequest[]>(reqPath);
      })
      .catch(() => frankentuneFetch<FrankentuneRequest[]>('/requests'))
      .then(reqs => {
        if (Array.isArray(reqs)) {
          setRequests(reqs);
          setRequestStates(prev => ({ ...buildRequestStateMap(reqs), ...prev }));
        }
      })
      .catch(() => {});
  }, [refreshHealth, loadDislikes]);

  useEffect(() => {
    if (pageTab === 'requests' || pageTab === 'soulseek') {
      void loadRequestsAndInbox(requestScope, role.admin);
    }
    if (pageTab === 'follows') void loadFollows();
  }, [pageTab, requestScope, role.admin, loadRequestsAndInbox, loadFollows]);

  const handleSaveEngineUrl = async () => {
    setEngineUrl(engineInput);
    const res = await checkEngineHealth();
    setHealth(res);
    if (res.ok) showToast(`Connected to Frankentune Engine ${res.version ?? ''}`, 2200, 'success');
    else showToast(`Engine check failed: ${res.error ?? 'unreachable'}`, 3000, 'error');
  };

  const runSearch = useCallback(async (rawQuery: string, tab: SearchTab, type: SearchEntityType) => {
    const q = rawQuery.trim();
    if (!q) return;
    setSearching(true);
    try {
      let path = '';
      if (tab === 'deezer') {
        path = `/deezer/search?type=${type}&q=${encodeURIComponent(q)}&limit=20`;
      } else if (tab === 'popular') {
        const t = type === 'artist' ? 'album' : type;
        path = `/search/popular?type=${t}&q=${encodeURIComponent(q)}&limit=20`;
      } else if (tab === 'discovery') {
        path = `/discovery/search?q=${encodeURIComponent(q)}`;
      } else {
        path = `/discogs/search?q=${encodeURIComponent(q)}`;
      }
      const data = await frankentuneFetch<{ results?: CatalogSearchItem[] } | CatalogSearchItem[]>(path);
      const list = Array.isArray(data) ? data : (data.results ?? []);
      setResults(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Search failed', 3000, 'error');
    } finally {
      setSearching(false);
    }
  }, []);

  useEffect(() => {
    if (initialQ.trim()) {
      setPageTab('search');
      setQuery(initialQ);
      void runSearch(initialQ, searchTab, entityType);
    }
  }, [initialQ]);

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    await runSearch(query, searchTab, entityType);
  };

  const handleSelectSearchTab = (tab: SearchTab) => {
    const nextType: SearchEntityType =
      tab !== 'deezer' && entityType === 'artist' ? 'album' : entityType;
    setSearchTab(tab);
    if (nextType !== entityType) setEntityType(nextType);
    if (query.trim()) {
      void runSearch(query, tab, nextType);
    } else {
      setResults([]);
    }
  };

  const handleSelectEntityType = (nextType: SearchEntityType) => {
    setEntityType(nextType);
    if (query.trim()) {
      void runSearch(query, searchTab, nextType);
    } else {
      setResults([]);
    }
  };

  useEffect(() => {
    return () => {
      previewAudioRef.current?.pause();
      previewAudioRef.current = null;
    };
  }, []);

  const toggleTrackPreview = (trackId: string, previewUrl?: string | null) => {
    if (!previewUrl) return;
    if (playingTrackId === trackId) {
      previewAudioRef.current?.pause();
      previewAudioRef.current = null;
      setPlayingTrackId(null);
      return;
    }
    previewAudioRef.current?.pause();
    const audio = new Audio(previewUrl);
    audio.onloadedmetadata = () => {
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 30;
      setTrackPreviewProgress({ current: 0, duration: dur });
    };
    audio.ontimeupdate = () => {
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 30;
      setTrackPreviewProgress({ current: audio.currentTime, duration: dur });
    };
    audio.onended = () => setPlayingTrackId(null);
    audio.onerror = () => setPlayingTrackId(null);
    previewAudioRef.current = audio;
    setPlayingTrackId(trackId);
    setTrackPreviewProgress({ current: 0, duration: 30 });
    void audio.play().catch(() => setPlayingTrackId(null));
  };

  const seekTrackPreview = (seconds: number) => {
    if (!previewAudioRef.current) return;
    previewAudioRef.current.currentTime = seconds;
    setTrackPreviewProgress(prev => ({ ...prev, current: seconds }));
  };

  const handleRequestGet = async (item: CatalogSearchItem) => {
    const key = String(item.id);
    const kind = entityType === 'track' ? 'track' : 'album';
    const source = searchTab === 'discogs' ? 'discogs' : 'deezer';
    const rKey = requestKey(source, kind, key);
    setRequestStates(prev => ({ ...prev, [rKey]: 'sending' }));
    try {
      const res = await frankentuneFetch<{ state?: string }>('/requests', {
        method: 'POST',
        body: {
          kind,
          source,
          source_id: key,
          artist: item.artist ?? '',
          album: item.title ?? item.album ?? item.name ?? '',
          mode: isPartialLibrary(item) ? 'missing' : 'full',
        },
      });
      setRequestStates(prev => ({ ...prev, [rKey]: res.state || 'queued' }));
      showToast(`Requested: ${item.title ?? item.name ?? item.id}`, 2500, 'success');
    } catch (err) {
      if (err instanceof FrankentuneError && err.status === 409) {
        const st = (err.detail as { state?: string } | undefined)?.state || 'queued';
        setRequestStates(prev => ({ ...prev, [rKey]: st }));
      } else {
        setRequestStates(prev => ({ ...prev, [rKey]: 'failed' }));
        showToast(err instanceof Error ? err.message : 'Request failed', 3000, 'error');
      }
    }
  };

  const handleFollowArtist = async (artistId: number, artistName?: string) => {
    setBusyId(`follow-${artistId}`);
    try {
      await frankentuneFetch(`/follows/${artistId}`, {
        method: 'PUT',
        body: {
          ...(artistName ? { artist_name: artistName } : {}),
          ...(!role.admin ? { like_only: true } : {}),
        },
      });
      showToast(role.admin ? 'Artist followed' : 'Artist liked', 2200, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Follow failed', 3000, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleUnfollow = async (artistId: number) => {
    try {
      await frankentuneFetch(`/follows/${artistId}`, { method: 'DELETE' });
      setFollows(prev => prev.filter(f => f.artist_id !== artistId));
      showToast('Unfollowed artist', 2000, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unfollow failed', 3000, 'error');
    }
  };

  const handleCancelRequest = async (rid: number) => {
    try {
      await frankentuneFetch(`/requests/${rid}/advance`, {
        method: 'POST',
        body: { state: 'cancelled', note: 'Cancelled from desktop' },
      });
      await loadRequestsAndInbox();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Cancel failed', 3000, 'error');
    }
  };

  const handleAnswerInbox = async (iid: number, answer: string) => {
    try {
      await frankentuneFetch(`/inbox/${iid}/answer`, { method: 'POST', body: { answer } });
      setInbox(prev => prev.filter(i => i.id !== iid));
      showToast('Answer submitted', 2000, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to submit answer', 3000, 'error');
    }
  };

  const handleSuggestionGet = async (albumId: number) => {
    try {
      await frankentuneFetch(`/follows/suggestions/${albumId}/get`, { method: 'POST' });
      setSuggestions(prev => prev.filter(s => s.album_id !== albumId));
      showToast('Added to Requests', 2200, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to request', 3000, 'error');
    }
  };

  const handleSuggestionDismiss = async (albumId: number) => {
    try {
      await frankentuneFetch(`/follows/suggestions/${albumId}/dismiss`, { method: 'POST' });
      setSuggestions(prev => prev.filter(s => s.album_id !== albumId));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Dismiss failed', 3000, 'error');
    }
  };

  const artistNameById = useMemo(() => {
    const map = new Map<number, string>();
    for (const f of follows) {
      if (f.artist_name) map.set(f.artist_id, f.artist_name);
    }
    return map;
  }, [follows]);

  const { newSuggestions, moreSuggestions } = useMemo(() => {
    const recent: FollowSuggestion[] = [];
    const older: FollowSuggestion[] = [];
    for (const s of suggestions) {
      if (isRecentRelease(s.release_date)) recent.push(s);
      else older.push(s);
    }
    return { newSuggestions: recent, moreSuggestions: older };
  }, [suggestions]);

  const { soulseekRequests, needsYouRequests, onTheWayRequests, addedRequests, missedRequests } =
    useMemo(() => {
      const soulseek: FrankentuneRequest[] = [];
      const needs: FrankentuneRequest[] = [];
      const onTheWay: FrankentuneRequest[] = [];
      const added: FrankentuneRequest[] = [];
      const missed: FrankentuneRequest[] = [];
      for (const r of requests) {
        const s = (r.state || '').toLowerCase();
        if (s === 'watching') soulseek.push(r);
        else if (s === 'needs_you') needs.push(r);
        else if (WAITING_STATES.has(s)) onTheWay.push(r);
        else if (DONE_STATES.has(s)) added.push(r);
        else if (MISSED_STATES.has(s)) missed.push(r);
        else onTheWay.push(r);
      }
      return {
        soulseekRequests: soulseek,
        needsYouRequests: needs,
        onTheWayRequests: onTheWay,
        addedRequests: added,
        missedRequests: missed,
      };
    }, [requests]);

  const renderRequestRow = (req: FrankentuneRequest) => {
    const tone = requestStateTone(req.state);
    const s = (req.state || '').toLowerCase();
    return (
      <div key={req.id} className="ft-row">
        <div className="ft-row-info">
          <div className="ft-card-title">
            {req.artist ? `${req.artist} — ` : ''}
            {req.album || req.title || req.source_id}
          </div>
          <div className="ft-card-sub">
            #{req.id}
            {req.created_by ? ` · ${req.created_by}` : ''} · {req.source} · {req.kind}
            {req.last_note ? ` · ${req.last_note}` : ''}
          </div>
        </div>
        <div className="ft-card-actions" style={{ marginTop: 0 }}>
          <span className={`ft-badge tone-${tone}`}>{requestStateLabel(req.state)}</span>
          {s !== 'filed' && s !== 'already_in_library' && s !== 'cancelled' && (
            <button
              type="button"
              className="btn btn-surface"
              onClick={() => void handleCancelRequest(req.id)}
            >
              <X size={13} /> Cancel
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="ft-page">
      <div className="ft-header">
        <div className="ft-title-group">
          <h1>Frankentune</h1>
          <p>Search &amp; Get releases, track requests, and manage followed artists</p>
        </div>

        <div className="ft-engine-bar">
          <span className={`ft-status-dot ${health?.ok ? 'ok' : health ? 'err' : ''}`} />
          <input
            type="text"
            value={engineInput}
            onChange={e => setEngineInput(e.target.value)}
            placeholder="http://192.168.1.122:9190"
            aria-label="Frankentune Engine URL"
          />
          <button type="button" className="btn btn-surface" onClick={() => void handleSaveEngineUrl()}>
            Connect
          </button>
        </div>
      </div>

      <div className="ft-tabs">
        <button
          type="button"
          className={`ft-tab ${pageTab === 'search' ? 'active' : ''}`}
          onClick={() => setPageTab('search')}
        >
          Get &amp; Search
        </button>
        <button
          type="button"
          className={`ft-tab ${pageTab === 'requests' ? 'active' : ''}`}
          onClick={() => setPageTab('requests')}
        >
          Requests &amp; Inbox
        </button>
        <button
          type="button"
          className={`ft-tab ${pageTab === 'soulseek' ? 'active' : ''}`}
          onClick={() => setPageTab('soulseek')}
        >
          Soulseek{soulseekRequests.length > 0 ? ` (${soulseekRequests.length})` : ''}
        </button>
        <button
          type="button"
          className={`ft-tab ${pageTab === 'follows' ? 'active' : ''}`}
          onClick={() => setPageTab('follows')}
        >
          {role.admin ? 'Follows' : 'Likes'}
        </button>
        {role.admin && (
          <button
            type="button"
            className={`ft-tab ${pageTab === 'admin' ? 'active' : ''}`}
            onClick={() => setPageTab('admin')}
          >
            Admin
          </button>
        )}
      </div>

      {pageTab === 'search' && (
        <>
          <div className="ft-search-controls">
            <form className="ft-search-form" onSubmit={e => void handleSearch(e)}>
              <input
                type="text"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Search artist, album, or track..."
              />
              <button type="submit" className="btn btn-primary" disabled={searching}>
                <Search size={15} />
                {searching ? 'Searching...' : 'Search'}
              </button>
            </form>

            <div className="ft-pill-row">
              {(['deezer', 'popular', 'discovery', 'discogs'] as SearchTab[]).map(tab => (
                <button
                  key={tab}
                  type="button"
                  className={`ft-pill ${searchTab === tab ? 'active' : ''}`}
                  onClick={() => handleSelectSearchTab(tab)}
                >
                  {tab.charAt(0).toUpperCase() + tab.slice(1)}
                </button>
              ))}
            </div>

            {(searchTab === 'deezer' || searchTab === 'popular') && (
              <div className="ft-pill-row">
                {(['album', 'track', ...(searchTab === 'deezer' ? ['artist'] : [])] as SearchEntityType[]).map(t => (
                  <button
                    key={t}
                    type="button"
                    className={`ft-pill ${entityType === t ? 'active' : ''}`}
                    onClick={() => handleSelectEntityType(t)}
                  >
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="ft-grid">
            {results.map(item => {
              const title = item.title ?? item.name ?? item.album ?? String(item.id);
              const sub = item.artist ?? (item.year ? String(item.year) : '');
              const isArtist = entityType === 'artist' && searchTab === 'deezer';
              const kind = entityType === 'track' ? 'track' : 'album';
              const source = searchTab === 'discogs' ? 'discogs' : 'deezer';
              const reqState = requestStates[requestKey(source, kind, item.id)];
              const locked = isRequestLocked(reqState);
              const canPreviewAlbum =
                (searchTab === 'deezer' || searchTab === 'popular') && entityType === 'album';
              const canOpenArtist = isArtist && Boolean(title);
              const clickable = canPreviewAlbum || canOpenArtist;
              const handleCardClick = canPreviewAlbum
                ? () => setSelectedAlbum(item)
                : canOpenArtist
                  ? () => setSelectedArtistName(title)
                  : undefined;
              const isTrackPreviewPlaying = playingTrackId === String(item.id);
              return (
                <div key={`${searchTab}-${item.id}`} className="ft-card">
                  {item.cover && (
                    <img
                      className={`ft-cover${clickable ? ' ft-clickable' : ''}`}
                      src={item.cover}
                      alt=""
                      loading="lazy"
                      onClick={handleCardClick}
                    />
                  )}
                  <div className="ft-card-body">
                    <div
                      className={`ft-card-title${clickable ? ' ft-clickable' : ''}`}
                      title={title}
                      onClick={handleCardClick}
                    >
                      {title}
                    </div>
                    {sub && <div className="ft-card-sub" title={sub}>{sub}</div>}
                    {entityType === 'track' && isTrackPreviewPlaying && item.preview && (
                      <PreviewWaveform
                        previewUrl={item.preview}
                        currentTime={trackPreviewProgress.current}
                        duration={trackPreviewProgress.duration}
                        onSeek={seekTrackPreview}
                      />
                    )}
                    <div className="ft-card-actions">
                      {isInLibrary(item) && <span className="ft-badge in-lib">In library</span>}
                      {isPartialLibrary(item) && (
                        <span className="ft-badge partial">
                          Partly here{getOwnedTracks(item) ? ` · ${getOwnedTracks(item)}` : ''}
                        </span>
                      )}
                      {entityType === 'track' && item.preview && (
                        <button
                          type="button"
                          className="btn btn-surface"
                          onClick={() => toggleTrackPreview(String(item.id), item.preview)}
                          title={isTrackPreviewPlaying ? 'Stop preview' : 'Play 30s preview'}
                        >
                          {isTrackPreviewPlaying ? <Square size={13} /> : <Play size={13} />}
                        </button>
                      )}
                      {!isArtist && !isInLibrary(item) && (
                        <button
                          type="button"
                          className={`btn ${locked ? 'btn-surface' : 'btn-primary'}`}
                          disabled={locked}
                          onClick={() => void handleRequestGet(item)}
                        >
                          {locked ? <Check size={13} /> : <Download size={13} />}
                          {reqState ? requestButtonLabel(reqState) : 'Get'}
                        </button>
                      )}
                      {isArtist && (
                        <button
                          type="button"
                          className="btn btn-surface"
                          disabled={busyId === `follow-${item.id}`}
                          onClick={() => void handleFollowArtist(Number(item.id), title)}
                        >
                          <UserPlus size={13} /> {role.admin ? 'Follow' : 'Like'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {!searching && results.length === 0 && (
            <div className="ft-empty">Search Deezer, Popular, Discovery, or Discogs to get music.</div>
          )}
        </>
      )}

      {pageTab === 'requests' && (
        <>
          <div className="ft-search-controls">
            <button
              type="button"
              className="btn btn-surface"
              onClick={() => void loadRequestsAndInbox(requestScope, role.admin)}
              disabled={loadingReqs}
            >
              <RefreshCw size={14} /> Refresh
            </button>
            {role.admin && (
              <div className="ft-pill-row">
                <button
                  type="button"
                  className={`ft-pill ${requestScope === 'all' ? 'active' : ''}`}
                  onClick={() => setRequestScope('all')}
                >
                  All
                </button>
                <button
                  type="button"
                  className={`ft-pill ${requestScope === 'mine' ? 'active' : ''}`}
                  onClick={() => setRequestScope('mine')}
                >
                  Mine
                </button>
              </div>
            )}
          </div>

          {inbox.length > 0 && (
            <>
              <div className="ft-section-title">Inbox ({inbox.length})</div>
              <div className="ft-list">
                {inbox.map(item => (
                  <div key={item.id} className="ft-row">
                    <div className="ft-row-info">
                      <div className="ft-card-title">{item.prompt}</div>
                      <div className="ft-card-sub">{item.kind} · {item.state}</div>
                    </div>
                    <div className="ft-card-actions">
                      {(item.options ?? ['yes', 'no']).map(opt => (
                        <button
                          key={opt}
                          type="button"
                          className="btn btn-primary"
                          onClick={() => void handleAnswerInbox(item.id, opt)}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {needsYouRequests.length > 0 && (
            <>
              <div className="ft-section-title">Needs you ({needsYouRequests.length})</div>
              <div className="ft-list">{needsYouRequests.map(renderRequestRow)}</div>
            </>
          )}

          {onTheWayRequests.length > 0 && (
            <>
              <div className="ft-section-title">On the way ({onTheWayRequests.length})</div>
              <div className="ft-list">{onTheWayRequests.map(renderRequestRow)}</div>
            </>
          )}

          {addedRequests.length > 0 && (
            <>
              <div className="ft-section-title">Added ({addedRequests.length})</div>
              <div className="ft-list">{addedRequests.map(renderRequestRow)}</div>
            </>
          )}

          {missedRequests.length > 0 && (
            <>
              <div className="ft-section-title">Missed &amp; Cancelled ({missedRequests.length})</div>
              <div className="ft-list">{missedRequests.map(renderRequestRow)}</div>
            </>
          )}

          {!loadingReqs &&
            needsYouRequests.length === 0 &&
            onTheWayRequests.length === 0 &&
            addedRequests.length === 0 &&
            missedRequests.length === 0 && (
              <div className="ft-empty">No requests yet.</div>
            )}
        </>
      )}

      {pageTab === 'soulseek' && (
        <>
          <div className="ft-card-actions">
            <button
              type="button"
              className="btn btn-surface"
              onClick={() => void loadRequestsAndInbox(requestScope, role.admin)}
              disabled={loadingReqs}
            >
              <RefreshCw size={14} /> Refresh
            </button>
          </div>
          <div className="ft-section-title">Watching Soulseek ({soulseekRequests.length})</div>
          <div className="ft-list">
            {soulseekRequests.map(renderRequestRow)}
            {!loadingReqs && soulseekRequests.length === 0 && (
              <div className="ft-empty">No items currently waiting on Soulseek.</div>
            )}
          </div>
        </>
      )}

      {pageTab === 'admin' && role.admin && <AdminTabPanel />}

      {pageTab === 'follows' && (
        <>
          <div className="ft-card-actions">
            <button type="button" className="btn btn-surface" onClick={() => void loadFollows()} disabled={loadingFollows}>
              <RefreshCw size={14} /> Refresh
            </button>
          </div>

          <div className="ft-section-title">New (last 90 days) · {newSuggestions.length}</div>
          <div className="ft-list">
            {newSuggestions.map(s => {
              const artistName = artistNameById.get(s.artist_id);
              const sub = [artistName, s.release_date ?? 'Undated', s.record_type ?? 'release']
                .filter(Boolean)
                .join(' · ');
              return (
                <div key={s.album_id} className="ft-row">
                  <div className="ft-row-info">
                    <div className="ft-card-title">{s.title}</div>
                    <div className="ft-card-sub">{sub}</div>
                  </div>
                  <div className="ft-card-actions">
                    <button type="button" className="btn btn-primary" onClick={() => void handleSuggestionGet(s.album_id)}>
                      <Download size={13} /> Get
                    </button>
                    <button type="button" className="btn btn-surface" onClick={() => void handleSuggestionDismiss(s.album_id)}>
                      Dismiss
                    </button>
                  </div>
                </div>
              );
            })}
            {newSuggestions.length === 0 && <div className="ft-empty">No new releases in the last 90 days.</div>}
          </div>

          {moreSuggestions.length > 0 && (
            <>
              <div className="ft-section-title">More · {moreSuggestions.length}</div>
              <div className="ft-list">
                {moreSuggestions.map(s => {
                  const artistName = artistNameById.get(s.artist_id);
                  const sub = [artistName, s.release_date ?? 'Undated', s.record_type ?? 'release']
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <div key={s.album_id} className="ft-row">
                      <div className="ft-row-info">
                        <div className="ft-card-title">{s.title}</div>
                        <div className="ft-card-sub">{sub}</div>
                      </div>
                      <div className="ft-card-actions">
                        <button type="button" className="btn btn-primary" onClick={() => void handleSuggestionGet(s.album_id)}>
                          <Download size={13} /> Get
                        </button>
                        <button type="button" className="btn btn-surface" onClick={() => void handleSuggestionDismiss(s.album_id)}>
                          Dismiss
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          <div className="ft-section-title">Followed Artists ({follows.length})</div>
          <div className="ft-grid">
            {follows.map(f => (
              <div key={f.artist_id} className="ft-card">
                {f.picture && <img className="ft-cover" src={f.picture} alt="" loading="lazy" />}
                <div className="ft-card-body">
                  <div className="ft-card-title">{f.artist_name}</div>
                  <div className="ft-card-sub">ID {f.artist_id}</div>
                  <div className="ft-card-actions">
                    <button
                      type="button"
                      className="btn btn-surface"
                      onClick={() => void handleUnfollow(f.artist_id)}
                    >
                      <UserMinus size={13} /> Unfollow
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          {!loadingFollows && follows.length === 0 && (
            <div className="ft-empty">You are not following any artists yet.</div>
          )}
        </>
      )}

      {selectedAlbum && (
        <AlbumPreviewModal
          album={selectedAlbum}
          albumRequestState={requestStates[requestKey('deezer', 'album', selectedAlbum.id)]}
          onAlbumStateChange={(sourceId, state) =>
            setRequestStates(prev => ({
              ...prev,
              [requestKey('deezer', 'album', sourceId)]: state,
            }))
          }
          onClose={() => setSelectedAlbum(null)}
        />
      )}

      {selectedArtistName &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="ft-modal-backdrop"
            onClick={() => setSelectedArtistName(null)}
            role="dialog"
            aria-modal="true"
          >
            <div className="ft-modal" style={{ maxWidth: 880 }} onClick={e => e.stopPropagation()}>
              <div className="ft-modal-header" style={{ justifyContent: 'space-between' }}>
                <div className="ft-card-title" style={{ fontSize: '1.1rem' }}>
                  {selectedArtistName}
                </div>
                <button
                  type="button"
                  className="btn btn-surface"
                  onClick={() => setSelectedArtistName(null)}
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="ft-modal-body">
                <ArtistCatalogSection artistName={selectedArtistName} />
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
