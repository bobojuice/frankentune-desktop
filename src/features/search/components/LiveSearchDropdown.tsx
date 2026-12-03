import { useEffect, useState, type RefObject } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Users, Disc3, Music, Database, Globe, Download, Check } from 'lucide-react';
import {
  FrankentuneError,
  frankentuneFetch,
  isInLibrary,
  isPartialLibrary,
  isRequestLocked,
  requestStateLabel,
  type CatalogSearchItem,
} from '@/features/frankentune';
import { useNavigateToAlbum, albumArtistDisplayName } from '@/features/album';
import { usePlayerStore } from '@/features/playback/store/playerStore';
import { useLiveSearchScopeStore } from '@/store/liveSearchScopeStore';
import { songToTrack } from '@/lib/media/songToTrack';
import { showToast } from '@/lib/dom/toast';
import { orbitGuestSuggestsQueueAdds } from '@/store/orbitRuntime';
import type { SearchResults } from '@/lib/api/subsonicTypes';
import ShareSearchResults from '@/features/search/components/ShareSearchResults';
import {
  LiveSearchAlbumThumb,
  LiveSearchSongThumb,
  LiveSearchArtistThumb,
} from '@/features/search/components/liveSearchResultThumbs';
import type { useShareSearch } from '@/features/search/hooks/useShareSearch';
import { useAuthStore } from '@/store/authStore';
import { buildArtistDetailPath } from '@/lib/navigation/detailServerScope';
import { ownedEntityKey } from '@/lib/util/ownedEntityKey';

export type LiveSearchSource = 'local' | 'network';

interface LiveSearchDropdownProps {
  dropdownRef: RefObject<HTMLDivElement | null>;
  results: SearchResults | null;
  searchSource: LiveSearchSource | null;
  activeIndex: number;
  loading: boolean;
  indexIncomplete: boolean;
  share: ReturnType<typeof useShareSearch>;
  setOpen: (open: boolean) => void;
}

/** Live-search results overlay: source badge, share match, and the artist/album/song sections. */
export default function LiveSearchDropdown({
  dropdownRef,
  results,
  searchSource,
  activeIndex,
  loading,
  indexIncomplete,
  share,
  setOpen,
}: LiveSearchDropdownProps) {
  const { t } = useTranslation();
  const query = useLiveSearchScopeStore(s => s.query);
  const setQuery = useLiveSearchScopeStore(s => s.setQuery);
  const activeServerId = useAuthStore(s => s.activeServerId);
  const navigate = useNavigate();
  const navigateToAlbum = useNavigateToAlbum();
  const enqueue = usePlayerStore(state => state.enqueue);
  const openContextMenu = usePlayerStore(state => state.openContextMenu);
  const ctxIsOpen = usePlayerStore(state => state.contextMenu.isOpen);
  const ctxItem = usePlayerStore(state => state.contextMenu.item as {
    id?: string;
    serverId?: string;
  } | null);
  const ctxType   = usePlayerStore(state => state.contextMenu.type);

  const [localOnly, setLocalOnly] = useState<boolean>(() => {
    try {
      return localStorage.getItem('frankentune:search-local-only') === '1';
    } catch {
      return false;
    }
  });
  const [ftResults, setFtResults] = useState<CatalogSearchItem[]>([]);
  const [ftLoading, setFtLoading] = useState(false);
  const [ftReqStates, setFtReqStates] = useState<Record<string, string>>({});

  const toggleLocalOnly = () => {
    setLocalOnly(prev => {
      const next = !prev;
      try {
        localStorage.setItem('frankentune:search-local-only', next ? '1' : '0');
      } catch {
        // ignore
      }
      if (next) setFtResults([]);
      return next;
    });
  };

  useEffect(() => {
    const trimmed = query.trim();
    if (localOnly || trimmed.length < 2 || share.shareMatch) {
      setFtResults([]);
      setFtLoading(false);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      setFtLoading(true);
      frankentuneFetch<{ results?: CatalogSearchItem[] }>(
        `/deezer/search?type=album&q=${encodeURIComponent(trimmed)}&limit=4`,
      )
        .then(data => {
          if (!cancelled) setFtResults(Array.isArray(data.results) ? data.results : []);
        })
        .catch(() => {
          if (!cancelled) setFtResults([]);
        })
        .finally(() => {
          if (!cancelled) setFtLoading(false);
        });
    }, 280);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, localOnly, share.shareMatch]);

  const handleFtGet = async (item: CatalogSearchItem) => {
    const key = String(item.id);
    setFtReqStates(prev => ({ ...prev, [key]: 'sending' }));
    try {
      const res = await frankentuneFetch<{ state?: string }>('/requests', {
        method: 'POST',
        body: {
          kind: 'album',
          source: 'deezer',
          source_id: key,
          artist: item.artist ?? '',
          album: item.title ?? item.album ?? '',
          mode: isPartialLibrary(item) ? 'missing' : 'full',
        },
      });
      setFtReqStates(prev => ({ ...prev, [key]: res.state || 'queued' }));
      showToast(`Requested: ${item.title ?? key}`, 2400, 'success');
    } catch (err) {
      if (err instanceof FrankentuneError && err.status === 409) {
        const st = (err.detail as { state?: string } | undefined)?.state || 'queued';
        setFtReqStates(prev => ({ ...prev, [key]: st }));
      } else {
        setFtReqStates(prev => ({ ...prev, [key]: 'failed' }));
        showToast(err instanceof Error ? err.message : 'Request failed', 2800, 'error');
      }
    }
  };

  const hasResults =
    !!share.shareMatch ||
    ftResults.length > 0 ||
    (results && (results.artists.length || results.albums.length || results.songs.length));

  const showIndexIncompleteBanner =
    indexIncomplete && !!query.trim() && (hasResults || loading);

  return (
    <div className="live-search-dropdown" id="search-results" role="listbox" ref={dropdownRef}>
      {showIndexIncompleteBanner && (
        <div className="live-search-index-incomplete" role="status" aria-live="polite">
          {t('search.indexIncompleteBanner')}
        </div>
      )}
      {searchSource && !share.shareMatch && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            paddingRight: 10,
          }}
        >
          <div
            className={`live-search-source live-search-source--${searchSource}`}
            data-tooltip={t(
              searchSource === 'local'
                ? 'search.localIndexBadgeTooltip'
                : 'search.networkSearchBadgeTooltip',
            )}
            data-tooltip-pos="bottom"
          >
            {searchSource === 'local' ? (
              <Database size={12} aria-hidden />
            ) : (
              <Globe size={12} aria-hidden />
            )}
            <span>
              {t(
                searchSource === 'local'
                  ? 'search.localIndexBadge'
                  : 'search.networkSearchBadge',
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={toggleLocalOnly}
            style={{
              fontSize: '0.72rem',
              padding: '2px 8px',
              borderRadius: 999,
              border: '1px solid rgba(255,255,255,0.16)',
              background: localOnly ? 'rgba(52, 211, 153, 0.2)' : 'rgba(255,255,255,0.06)',
              color: 'inherit',
              cursor: 'pointer',
            }}
            title="Toggle between searching everywhere (library + Frankentune) or local library only"
          >
            {localOnly ? 'Local only: ON' : 'Local only: OFF'}
          </button>
        </div>
      )}

      {!hasResults && !loading && (
        <div className="search-empty">{t('search.noResults', { query: query.trim() })}</div>
      )}

      {share.shareMatch && (
        <ShareSearchResults
          variant="desktop"
          shareMatch={share.shareMatch}
          shareServerLabel={share.shareServerLabel}
          shareCoverServer={share.shareCoverServer}
          activeIndex={activeIndex}
          shareQueueBusy={share.shareQueueBusy}
          onEnqueue={() => void share.enqueueShareMatch()}
          onPlayNavidromePublic={() => void share.playNavidromePublic()}
          onOpenAlbum={share.openShareAlbum}
          onOpenArtist={share.openShareArtist}
          onOpenComposer={share.openShareComposer}
          onOpenPlaylist={share.openSharePlaylist}
          onContextMenu={(e, item, type) => openContextMenu(e.clientX, e.clientY, item, type)}
          shareTrackSong={share.shareTrackSong}
          shareTrackResolving={share.shareTrackResolving}
          shareTrackUnavailable={share.shareTrackUnavailable}
          shareAlbum={share.shareAlbum}
          shareAlbumResolving={share.shareAlbumResolving}
          shareAlbumUnavailable={share.shareAlbumUnavailable}
          shareArtist={share.shareArtist}
          shareArtistResolving={share.shareArtistResolving}
          shareArtistUnavailable={share.shareArtistUnavailable}
          shareComposer={share.shareComposer}
          shareComposerResolving={share.shareComposerResolving}
          shareComposerUnavailable={share.shareComposerUnavailable}
          sharePlaylist={share.sharePlaylist}
          sharePlaylistResolving={share.sharePlaylistResolving}
          sharePlaylistUnavailable={share.sharePlaylistUnavailable}
          navidromeShareInfo={share.navidromeShareInfo}
          navidromeShareResolving={share.navidromeShareResolving}
          navidromeShareError={share.navidromeShareError}
        />
      )}

      {(() => {
        if (share.shareMatch) return null;
        let idx = 0;
        return <>
          {results?.artists.length ? (
            <div className="search-section">
              <div className="search-section-label"><Users size={12} /> {t('search.artists')}</div>
              {results.artists.map(a => {
                const i = idx++;
                const isCtxActive = ctxIsOpen
                  && ctxType === 'artist'
                  && !!ctxItem?.id
                  && ownedEntityKey(a) === ownedEntityKey({ id: ctxItem.id, serverId: ctxItem.serverId });
                return (
                  <button key={ownedEntityKey(a)} className={`search-result-item${activeIndex === i ? ' active' : ''}${isCtxActive ? ' context-active' : ''}`}
                    onClick={() => {
                      navigate(buildArtistDetailPath(a.id, { serverId: a.serverId ?? activeServerId }));
                      setOpen(false);
                      setQuery('');
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      openContextMenu(e.clientX, e.clientY, a, 'artist');
                    }}
                    role="option" aria-selected={activeIndex === i}>
                    <LiveSearchArtistThumb artist={a} />
                    <div>
                      <div className="search-result-name">{a.name}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : null}

          {results?.albums.length ? (
            <div className="search-section">
              <div className="search-section-label"><Disc3 size={12} /> {t('search.albums')}</div>
              {results.albums.map(a => {
                const i = idx++;
                const isCtxActive = ctxIsOpen
                  && ctxType === 'album'
                  && !!ctxItem?.id
                  && ownedEntityKey(a) === ownedEntityKey({ id: ctxItem.id, serverId: ctxItem.serverId });
                return (
                  <button key={ownedEntityKey(a)} className={`search-result-item${activeIndex === i ? ' active' : ''}${isCtxActive ? ' context-active' : ''}`}
                    onClick={() => {
                      navigateToAlbum(a.id, { serverId: a.serverId ?? activeServerId });
                      setOpen(false);
                      setQuery('');
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      openContextMenu(e.clientX, e.clientY, a, 'album');
                    }}
                    role="option" aria-selected={activeIndex === i}>
                    {a.coverArt ? (
                      <LiveSearchAlbumThumb albumId={a.id} coverArt={a.coverArt} serverId={a.serverId} album={a} />
                    ) : (
                      <div className="search-result-icon"><Disc3 size={14} /></div>
                    )}
                    <div>
                      <div className="search-result-name">{a.name}</div>
                      <div className="search-result-sub">{albumArtistDisplayName(a)}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : null}

          {results?.songs.length ? (
            <div className="search-section">
              <div className="search-section-label"><Music size={12} /> {t('search.songs')}</div>
              {results.songs.map(s => {
                const i = idx++;
                const isCtxActive = ctxIsOpen
                  && ctxType === 'song'
                  && !!ctxItem?.id
                  && ownedEntityKey(s) === ownedEntityKey({ id: ctxItem.id, serverId: ctxItem.serverId });
                return (
                  <button key={ownedEntityKey(s)} className={`search-result-item${activeIndex === i ? ' active' : ''}${isCtxActive ? ' context-active' : ''}`}
                    onClick={() => {
                      const track = songToTrack(s);
                      enqueue([track]);
                      if (!orbitGuestSuggestsQueueAdds()) showToast(t('search.addedToQueueToast', { title: track.title }), 2200, 'info');
                      setOpen(false); setQuery('');
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      // Keep the dropdown open — context menu portal renders above it,
                      // and closing here would yank the list out from under the user.
                      openContextMenu(e.clientX, e.clientY, songToTrack(s), 'song');
                    }}
                    role="option" aria-selected={activeIndex === i}>
                    <LiveSearchSongThumb song={s} />
                    <div>
                      <div className="search-result-name">{s.title}</div>
                      <div className="search-result-sub">{s.artist} · {s.album}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : null}
        </>;
      })()}
      {!localOnly && !share.shareMatch && (ftLoading || ftResults.length > 0) && (
        <div className="search-section" style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 6 }}>
          <div className="search-section-label">
            <Download size={12} /> Frankentune (Deezer){ftLoading ? ' · Searching…' : ''}
          </div>
          {ftResults.map(item => {
            const key = String(item.id);
            const title = item.title ?? item.album ?? key;
            const owned = isInLibrary(item);
            const st = ftReqStates[key];
            const locked = isRequestLocked(st);
            return (
              <div
                key={`ft-${key}`}
                className="search-result-item"
                style={{ justifyContent: 'space-between', cursor: 'pointer' }}
                onClick={() => {
                  const q = query.trim();
                  setOpen(false);
                  setQuery('');
                  navigate(`/frankentune?q=${encodeURIComponent(title || q)}`);
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  {item.cover ? (
                    <img
                      src={item.cover}
                      alt=""
                      style={{ width: 32, height: 32, borderRadius: 4, objectFit: 'cover', flexShrink: 0 }}
                    />
                  ) : (
                    <div className="search-result-icon"><Disc3 size={14} /></div>
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div className="search-result-name">{title}</div>
                    {item.artist && <div className="search-result-sub">{item.artist}</div>}
                  </div>
                </div>
                {owned ? (
                  <span style={{ fontSize: '0.72rem', color: '#6ee7b7', fontWeight: 600, flexShrink: 0 }}>
                    In library
                  </span>
                ) : (
                  <button
                    type="button"
                    className={`btn ${locked ? 'btn-surface' : 'btn-primary'}`}
                    style={{ padding: '4px 10px', fontSize: '0.75rem', flexShrink: 0 }}
                    disabled={locked}
                    onClick={e => {
                      e.stopPropagation();
                      void handleFtGet(item);
                    }}
                  >
                    {locked ? <Check size={12} /> : <Download size={12} />}
                    {st ? requestStateLabel(st) : 'Get'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {query.trim().length > 0 && (
        <div className="search-section" style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 6 }}>
          <button
            type="button"
            className="search-result-item"
            onClick={() => {
              const q = query.trim();
              setOpen(false);
              setQuery('');
              navigate(`/frankentune?q=${encodeURIComponent(q)}`);
            }}
          >
            <Download size={15} />
            <div>
              <div className="search-result-name">Search &amp; Get &ldquo;{query.trim()}&rdquo; on Frankentune</div>
              <div className="search-result-sub">Deezer, Popular, Discovery &amp; Discogs</div>
            </div>
          </button>
        </div>
      )}
    </div>
  );
}
