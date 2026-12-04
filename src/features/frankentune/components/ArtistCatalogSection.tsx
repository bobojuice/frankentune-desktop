import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, Check, Download, UserMinus, UserPlus } from 'lucide-react';
import { showToast } from '@/lib/dom/toast';
import { FrankentuneError, frankentuneFetch } from '../api';
import {
  buildRequestStateMap,
  isRequestLocked,
  requestButtonLabel,
  requestKey,
} from '../requestState';
import {
  getOwnedTracks,
  getTotalTracks,
  isInLibrary,
  isPartialLibrary,
  type CatalogSearchItem,
  type FrankentuneRequest,
  type FrankentuneRole,
} from '../types';
import AlbumPreviewModal from './AlbumPreviewModal';
import '../pages/FrankentunePage.css';

interface Props {
  artistName: string;
}

interface ArtistOverviewResponse {
  artist?: CatalogSearchItem;
  albums?: CatalogSearchItem[];
}

export default function ArtistCatalogSection({ artistName }: Props) {
  const [deezerArtistId, setDeezerArtistId] = useState<number | null>(null);
  const [following, setFollowing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [isAdmin, setIsAdmin] = useState(true);
  const [albums, setAlbums] = useState<CatalogSearchItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'missing' | 'all'>('missing');
  const [sortMode, setSortMode] = useState<'popular' | 'newest' | 'oldest'>('popular');
  const [requestStates, setRequestStates] = useState<Record<string, string>>({});
  const [selectedAlbum, setSelectedAlbum] = useState<CatalogSearchItem | null>(null);
  const [getAllProgress, setGetAllProgress] = useState<{
    done: number;
    total: number;
    waitingSec?: number;
  } | null>(null);

  const loadCatalog = useCallback(
    async (name: string, curated: boolean) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      setLoading(true);
      setError(null);
      try {
        const searchRes = await frankentuneFetch<{ results?: CatalogSearchItem[] }>(
          `/deezer/search?type=artist&q=${encodeURIComponent(trimmed)}&limit=5`,
        );
        const list = searchRes.results ?? [];
        if (list.length === 0) {
          setDeezerArtistId(null);
          setAlbums([]);
          setLoading(false);
          return;
        }
        const norm = trimmed.toLowerCase();
        const matched =
          list.find(a => (a.title ?? a.name ?? '').trim().toLowerCase() === norm) ?? list[0];
        const id = Number(matched.id);
        setDeezerArtistId(id);

        const [overview, followStatus, myReqs, me] = await Promise.all([
          frankentuneFetch<ArtistOverviewResponse>(
            `/deezer/artists/${id}?curated=${curated ? 'true' : 'false'}&sort=popular`,
          ),
          frankentuneFetch<{ following?: boolean }>(`/follows/status/${id}`).catch(() => ({
            following: false,
          })),
          frankentuneFetch<FrankentuneRequest[]>('/requests').catch(() => []),
          frankentuneFetch<FrankentuneRole>('/me').catch(() => ({ admin: true })),
        ]);
        setAlbums(Array.isArray(overview.albums) ? overview.albums : []);
        setFollowing(Boolean(followStatus.following));
        setIsAdmin(Boolean(me?.admin ?? true));
        if (Array.isArray(myReqs)) {
          setRequestStates(prev => ({ ...buildRequestStateMap(myReqs), ...prev }));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Engine unavailable');
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadCatalog(artistName, filterMode === 'missing');
  }, [artistName, filterMode, loadCatalog]);

  const handleToggleFollow = async () => {
    if (!deezerArtistId) return;
    setFollowBusy(true);
    try {
      if (following) {
        await frankentuneFetch(`/follows/${deezerArtistId}`, { method: 'DELETE' });
        setFollowing(false);
        showToast(isAdmin ? `Unfollowed ${artistName}` : `Unliked ${artistName}`, 2000, 'info');
      } else {
        await frankentuneFetch(`/follows/${deezerArtistId}`, {
          method: 'PUT',
          body: {
            artist_name: artistName,
            ...(!isAdmin ? { like_only: true } : {}),
          },
        });
        setFollowing(true);
        showToast(isAdmin ? `Following ${artistName}` : `Liked ${artistName}`, 2200, 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Follow update failed', 2500, 'error');
    } finally {
      setFollowBusy(false);
    }
  };

  const handleGet = async (album: CatalogSearchItem) => {
    const key = String(album.id);
    const rKey = requestKey('deezer', 'album', key);
    setRequestStates(prev => ({ ...prev, [rKey]: 'sending' }));
    try {
      const res = await frankentuneFetch<{ state?: string }>('/requests', {
        method: 'POST',
        body: {
          kind: 'album',
          source: 'deezer',
          source_id: key,
          artist: album.artist ?? artistName,
          album: album.title ?? album.album ?? '',
          mode: isPartialLibrary(album) ? 'missing' : 'full',
        },
      });
      setRequestStates(prev => ({ ...prev, [rKey]: res.state || 'queued' }));
      showToast(`Requested: ${album.title ?? key}`, 2400, 'success');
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

  const missingAlbums = useMemo(
    () =>
      albums.filter(
        a =>
          !isInLibrary(a) &&
          a.record_type !== 'single' &&
          a.record_type !== 'compile',
      ),
    [albums],
  );

  const unrequestedMissing = useMemo(
    () =>
      missingAlbums.filter(
        a => !isRequestLocked(requestStates[requestKey('deezer', 'album', a.id)]),
      ),
    [missingAlbums, requestStates],
  );

  const handleGetAll = async () => {
    if (getAllProgress || unrequestedMissing.length === 0) return;
    const BATCH_SIZE = 10;
    const REFILL_WAIT_SEC = 20;
    const queue = [...unrequestedMissing];
    setGetAllProgress({ done: 0, total: queue.length });
    let requested = 0;
    let completed = 0;
    const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

    const submitOne = async (album: CatalogSearchItem): Promise<boolean> => {
      const key = String(album.id);
      const rKey = requestKey('deezer', 'album', key);
      setRequestStates(prev => ({ ...prev, [rKey]: 'sending' }));
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const res = await frankentuneFetch<{ state?: string }>('/requests', {
            method: 'POST',
            body: {
              kind: 'album',
              source: 'deezer',
              source_id: key,
              artist: album.artist ?? artistName,
              album: album.title ?? album.album ?? '',
              mode: isPartialLibrary(album) ? 'missing' : 'full',
            },
          });
          setRequestStates(prev => ({ ...prev, [rKey]: res.state || 'queued' }));
          return true;
        } catch (err) {
          if (err instanceof FrankentuneError && err.status === 409) {
            const st = (err.detail as { state?: string } | undefined)?.state || 'queued';
            setRequestStates(prev => ({ ...prev, [rKey]: st }));
            return false;
          }
          if (err instanceof FrankentuneError && err.status === 429 && attempt < 3) {
            await sleep(4000 * attempt);
            continue;
          }
          setRequestStates(prev => ({ ...prev, [rKey]: 'failed' }));
          return false;
        }
      }
      return false;
    };

    for (let start = 0; start < queue.length; start += BATCH_SIZE) {
      if (start > 0) {
        for (let sec = REFILL_WAIT_SEC; sec > 0; sec--) {
          setGetAllProgress({ done: completed, total: queue.length, waitingSec: sec });
          await sleep(1000);
        }
        setGetAllProgress({ done: completed, total: queue.length });
      }
      const batch = queue.slice(start, start + BATCH_SIZE);
      await Promise.all(
        batch.map(async album => {
          const ok = await submitOne(album);
          if (ok) requested += 1;
          completed += 1;
          setGetAllProgress({ done: completed, total: queue.length });
        }),
      );
    }

    setGetAllProgress(null);
    showToast(`Requested ${requested} of ${queue.length} missing releases`, 2800, 'success');
  };

  const visibleAlbums = useMemo(() => {
    const base = filterMode === 'all' ? [...albums] : [...missingAlbums];
    const dateKey = (a: CatalogSearchItem) => (a.release_date || '').slice(0, 10);
    if (sortMode === 'newest') {
      base.sort((a, b) => {
        const da = dateKey(a);
        const db = dateKey(b);
        if (!da && !db) return 0;
        if (!da) return 1;
        if (!db) return -1;
        return db.localeCompare(da);
      });
    } else if (sortMode === 'oldest') {
      base.sort((a, b) => {
        const da = dateKey(a);
        const db = dateKey(b);
        if (!da && !db) return 0;
        if (!da) return 1;
        if (!db) return -1;
        return da.localeCompare(db);
      });
    } else {
      base.sort((a, b) => {
        const la = a.listens ?? 0;
        const lb = b.listens ?? 0;
        if (lb !== la) return lb - la;
        const fa = a.fans ?? 0;
        const fb = b.fans ?? 0;
        if (fb !== fa) return fb - fa;
        return dateKey(b).localeCompare(dateKey(a));
      });
    }
    return base;
  }, [albums, filterMode, missingAlbums, sortMode]);

  const cycleSortMode = () => {
    setSortMode(prev => (prev === 'popular' ? 'newest' : prev === 'newest' ? 'oldest' : 'popular'));
  };

  const sortLabel =
    sortMode === 'popular' ? 'Popular' : sortMode === 'newest' ? 'Newest' : 'Oldest';

  const missingCount = missingAlbums.length;

  if (!artistName.trim()) return null;

  return (
    <section style={{ marginTop: '2.25rem', paddingTop: '1.25rem', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          flexWrap: 'wrap',
          marginBottom: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <h2 className="section-title" style={{ margin: 0 }}>
            Missing &amp; Catalog Releases
          </h2>
          {!loading && albums.length > 0 && (
            <span className="ft-badge">
              {missingCount} missing · {albums.length} total
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          {!loading && unrequestedMissing.length > 0 && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={Boolean(getAllProgress)}
              onClick={() => void handleGetAll()}
            >
              <Download size={14} />
              {getAllProgress
                ? getAllProgress.waitingSec
                  ? `Batch ${getAllProgress.done}/${getAllProgress.total} · next in ${getAllProgress.waitingSec}s…`
                  : `Getting ${getAllProgress.done}/${getAllProgress.total}…`
                : `Get All (${unrequestedMissing.length})`}
            </button>
          )}
          {deezerArtistId && (
            <button
              type="button"
              className={`btn ${following ? 'btn-surface' : 'btn-primary'}`}
              disabled={followBusy}
              onClick={() => void handleToggleFollow()}
            >
              {following ? <UserMinus size={14} /> : <UserPlus size={14} />}
              {isAdmin ? (following ? 'Following' : 'Follow') : (following ? 'Liked' : 'Like')}
            </button>
          )}
          <div className="ft-pill-row">
            <button
              type="button"
              className={`ft-pill ${filterMode === 'missing' ? 'active' : ''}`}
              onClick={() => setFilterMode('missing')}
            >
              Missing
            </button>
            <button
              type="button"
              className={`ft-pill ${filterMode === 'all' ? 'active' : ''}`}
              onClick={() => setFilterMode('all')}
            >
              All
            </button>
          </div>
          <button
            type="button"
            className="ft-pill active"
            onClick={cycleSortMode}
            title="Cycle sort order: Popular → Newest → Oldest"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <ArrowUpDown size={12} />
            Sort: {sortLabel}
          </button>
        </div>
      </div>

      {loading && <div className="ft-empty">Checking Frankentune catalog...</div>}
      {!loading && error && (
        <div className="ft-empty">Frankentune catalog unavailable ({error}).</div>
      )}
      {!loading && !error && visibleAlbums.length === 0 && (
        <div className="ft-empty">
          {filterMode === 'missing'
            ? 'No missing releases found on Deezer for this artist.'
            : 'No releases found on Deezer for this artist.'}
        </div>
      )}

      {!loading && !error && visibleAlbums.length > 0 && (
        <div className="ft-grid">
          {visibleAlbums.map(album => {
            const key = String(album.id);
            const title = album.title ?? album.album ?? key;
            const rKey = requestKey('deezer', 'album', key);
            const reqState = requestStates[rKey];
            const locked = isRequestLocked(reqState);
            const year = album.release_date ? album.release_date.slice(0, 4) : '';
            const sub = [year, album.record_type].filter(Boolean).join(' · ');
            return (
              <div key={key} className="ft-card">
                {album.cover && (
                  <img
                    className="ft-cover ft-clickable"
                    src={album.cover}
                    alt=""
                    loading="lazy"
                    onClick={() => setSelectedAlbum(album)}
                  />
                )}
                <div className="ft-card-body">
                  <div
                    className="ft-card-title ft-clickable"
                    title={title}
                    onClick={() => setSelectedAlbum(album)}
                  >
                    {title}
                  </div>
                  {sub && <div className="ft-card-sub">{sub}</div>}
                  <div className="ft-card-actions">
                    {isInLibrary(album) ? (
                      <span className="ft-badge in-lib">In library</span>
                    ) : isPartialLibrary(album) ? (
                      <span className="ft-badge partial">
                        Partly here{getOwnedTracks(album) ? ` · ${getOwnedTracks(album)}${getTotalTracks(album) ? ` of ${getTotalTracks(album)}` : ''}` : ''}
                      </span>
                    ) : null}
                    {!isInLibrary(album) && (
                      <button
                        type="button"
                        className={`btn ${locked ? 'btn-surface' : 'btn-primary'}`}
                        disabled={locked}
                        onClick={() => void handleGet(album)}
                      >
                        {locked ? <Check size={13} /> : <Download size={13} />}
                        {reqState ? requestButtonLabel(reqState) : 'Get'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selectedAlbum && (
        <AlbumPreviewModal
          album={selectedAlbum}
          artistFallback={artistName}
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
    </section>
  );
}
