import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Download, UserMinus, UserPlus } from 'lucide-react';
import { showToast } from '@/lib/dom/toast';
import { frankentuneFetch } from '../api';
import {
  getOwnedTracks,
  getTotalTracks,
  isInLibrary,
  isPartialLibrary,
  type CatalogSearchItem,
} from '../types';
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
  const [albums, setAlbums] = useState<CatalogSearchItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'missing' | 'all'>('missing');
  const [sortMode, setSortMode] = useState<'popular' | 'newest'>('popular');
  const [requestedIds, setRequestedIds] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadCatalog = useCallback(async (name: string, sort: 'popular' | 'newest') => {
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

      const [overview, followStatus] = await Promise.all([
        frankentuneFetch<ArtistOverviewResponse>(
          `/deezer/artists/${id}?curated=true&sort=${sort}`,
        ),
        frankentuneFetch<{ following?: boolean }>(`/follows/status/${id}`).catch(() => ({
          following: false,
        })),
      ]);
      setAlbums(Array.isArray(overview.albums) ? overview.albums : []);
      setFollowing(Boolean(followStatus.following));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Engine unavailable');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog(artistName, sortMode);
  }, [artistName, sortMode, loadCatalog]);

  const handleToggleFollow = async () => {
    if (!deezerArtistId) return;
    setFollowBusy(true);
    try {
      if (following) {
        await frankentuneFetch(`/follows/${deezerArtistId}`, { method: 'DELETE' });
        setFollowing(false);
        showToast(`Unfollowed ${artistName}`, 2000, 'info');
      } else {
        await frankentuneFetch(`/follows/${deezerArtistId}`, { method: 'PUT', body: {} });
        setFollowing(true);
        showToast(`Following ${artistName}`, 2200, 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Follow update failed', 2500, 'error');
    } finally {
      setFollowBusy(false);
    }
  };

  const handleGet = async (album: CatalogSearchItem) => {
    const key = String(album.id);
    setBusyId(key);
    try {
      await frankentuneFetch('/requests', {
        method: 'POST',
        body: {
          kind: 'album',
          source: 'deezer',
          source_id: key,
          artist: album.artist ?? artistName,
          album: album.title ?? album.album ?? '',
          mode: 'missing',
        },
      });
      setRequestedIds(prev => ({ ...prev, [key]: true }));
      showToast(`Requested: ${album.title ?? key}`, 2400, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Request failed', 3000, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const visibleAlbums = useMemo(() => {
    if (filterMode === 'all') return albums;
    return albums.filter(a => !isInLibrary(a));
  }, [albums, filterMode]);

  const missingCount = useMemo(
    () => albums.filter(a => !isInLibrary(a)).length,
    [albums],
  );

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
          {deezerArtistId && (
            <button
              type="button"
              className={`btn ${following ? 'btn-surface' : 'btn-primary'}`}
              disabled={followBusy}
              onClick={() => void handleToggleFollow()}
            >
              {following ? <UserMinus size={14} /> : <UserPlus size={14} />}
              {following ? 'Following' : 'Follow'}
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
          <div className="ft-pill-row">
            <button
              type="button"
              className={`ft-pill ${sortMode === 'popular' ? 'active' : ''}`}
              onClick={() => setSortMode('popular')}
            >
              Popular
            </button>
            <button
              type="button"
              className={`ft-pill ${sortMode === 'newest' ? 'active' : ''}`}
              onClick={() => setSortMode('newest')}
            >
              Newest
            </button>
          </div>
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
            const requested = Boolean(requestedIds[key]);
            const year = album.release_date ? album.release_date.slice(0, 4) : '';
            const sub = [year, album.record_type].filter(Boolean).join(' · ');
            return (
              <div key={key} className="ft-card">
                {album.cover && <img className="ft-cover" src={album.cover} alt="" loading="lazy" />}
                <div className="ft-card-body">
                  <div className="ft-card-title" title={title}>{title}</div>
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
                        className="btn btn-primary"
                        disabled={busyId === key || requested}
                        onClick={() => void handleGet(album)}
                      >
                        {requested ? <Check size={13} /> : <Download size={13} />}
                        {requested ? 'Requested' : 'Get'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
