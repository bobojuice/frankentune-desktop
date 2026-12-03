import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Download, Play, Square, X } from 'lucide-react';
import { showToast } from '@/lib/dom/toast';
import { FrankentuneError, frankentuneFetch } from '../api';
import { isRequestLocked, requestStateLabel } from '../requestState';
import { isInLibrary, isPartialLibrary, type CatalogSearchItem } from '../types';

interface AlbumOverviewPayload {
  album?: CatalogSearchItem;
  tracks?: Array<
    CatalogSearchItem & {
      duration?: number;
      position?: number;
      disc?: number;
      preview?: string | null;
    }
  >;
}

interface Props {
  album: CatalogSearchItem;
  artistFallback?: string;
  albumRequestState?: string;
  onAlbumStateChange?: (sourceId: string, state: string) => void;
  onClose: () => void;
}

function formatDuration(seconds?: number): string {
  if (!seconds || seconds < 1) return '';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export default function AlbumPreviewModal({
  album,
  artistFallback = '',
  albumRequestState,
  onAlbumStateChange,
  onClose,
}: Props) {
  const [detail, setDetail] = useState<AlbumOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [localAlbumState, setLocalAlbumState] = useState<string | undefined>(albumRequestState);
  const [trackStates, setTrackStates] = useState<Record<string, string>>({});
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
  const [previewProgress, setPreviewProgress] = useState<{ current: number; duration: number }>({
    current: 0,
    duration: 30,
  });
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setLocalAlbumState(albumRequestState);
  }, [albumRequestState]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    frankentuneFetch<AlbumOverviewPayload>(`/deezer/albums/${album.id}`)
      .then(res => {
        if (!cancelled) setDetail(res);
      })
      .catch(err => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load tracks');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [album.id]);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, []);

  const stopPreview = () => {
    audioRef.current?.pause();
    audioRef.current = null;
    setPlayingTrackId(null);
  };

  const togglePreview = (trackId: string, url?: string | null) => {
    if (!url) return;
    if (playingTrackId === trackId) {
      stopPreview();
      return;
    }
    stopPreview();
    const audio = new Audio(url);
    audio.onloadedmetadata = () => {
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 30;
      const startAt = dur >= 20 ? 8 : Math.floor(dur * 0.25);
      if (startAt > 0 && startAt < dur - 2) {
        try {
          audio.currentTime = startAt;
        } catch {
          // ignore if browser blocks seek before play
        }
      }
      setPreviewProgress({ current: audio.currentTime, duration: dur });
    };
    audio.ontimeupdate = () => {
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 30;
      setPreviewProgress({ current: audio.currentTime, duration: dur });
    };
    audio.onended = () => setPlayingTrackId(null);
    audio.onerror = () => setPlayingTrackId(null);
    audioRef.current = audio;
    setPlayingTrackId(trackId);
    setPreviewProgress({ current: 0, duration: 30 });
    void audio.play().catch(() => setPlayingTrackId(null));
  };

  const seekPreview = (seconds: number) => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = seconds;
    setPreviewProgress(prev => ({ ...prev, current: seconds }));
  };

  const activeAlbum = detail?.album ?? album;
  const tracks = detail?.tracks ?? [];
  const albumKey = String(activeAlbum.id);
  const albumLocked = isRequestLocked(localAlbumState);
  const albumOwned = isInLibrary(activeAlbum);

  const handleGetAlbum = async () => {
    setLocalAlbumState('sending');
    onAlbumStateChange?.(albumKey, 'sending');
    try {
      const res = await frankentuneFetch<{ state?: string }>('/requests', {
        method: 'POST',
        body: {
          kind: 'album',
          source: 'deezer',
          source_id: albumKey,
          artist: activeAlbum.artist ?? artistFallback,
          album: activeAlbum.title ?? activeAlbum.album ?? '',
          mode: isPartialLibrary(activeAlbum) ? 'missing' : 'full',
        },
      });
      const next = res.state || 'queued';
      setLocalAlbumState(next);
      onAlbumStateChange?.(albumKey, next);
      showToast(`Requested: ${activeAlbum.title ?? albumKey}`, 2400, 'success');
    } catch (err) {
      if (err instanceof FrankentuneError && err.status === 409) {
        const st = (err.detail as { state?: string } | undefined)?.state || 'queued';
        setLocalAlbumState(st);
        onAlbumStateChange?.(albumKey, st);
      } else {
        setLocalAlbumState('failed');
        onAlbumStateChange?.(albumKey, 'failed');
        showToast(err instanceof Error ? err.message : 'Request failed', 3000, 'error');
      }
    }
  };

  const handleGetTrack = async (track: NonNullable<AlbumOverviewPayload['tracks']>[number]) => {
    const key = String(track.id);
    setTrackStates(prev => ({ ...prev, [key]: 'sending' }));
    try {
      const res = await frankentuneFetch<{ state?: string }>('/requests', {
        method: 'POST',
        body: {
          kind: 'track',
          source: 'deezer',
          source_id: key,
          artist: track.artist ?? activeAlbum.artist ?? artistFallback,
          album: activeAlbum.title ?? activeAlbum.album ?? '',
          title: track.title ?? '',
          mode: 'full',
        },
      });
      setTrackStates(prev => ({ ...prev, [key]: res.state || 'queued' }));
      showToast(`Requested track: ${track.title ?? key}`, 2200, 'success');
    } catch (err) {
      if (err instanceof FrankentuneError && err.status === 409) {
        const st = (err.detail as { state?: string } | undefined)?.state || 'queued';
        setTrackStates(prev => ({ ...prev, [key]: st }));
      } else {
        setTrackStates(prev => ({ ...prev, [key]: 'failed' }));
        showToast(err instanceof Error ? err.message : 'Track request failed', 3000, 'error');
      }
    }
  };

  const year = activeAlbum.release_date ? activeAlbum.release_date.slice(0, 4) : '';
  const meta = [activeAlbum.artist || artistFallback, year, activeAlbum.record_type]
    .filter(Boolean)
    .join(' · ');

  const modalContent = (
    <div className="ft-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="ft-modal" onClick={e => e.stopPropagation()}>
        <div className="ft-modal-header">
          {activeAlbum.cover && <img className="ft-cover" src={activeAlbum.cover} alt="" />}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="ft-card-title" style={{ fontSize: '1.1rem' }}>
              {activeAlbum.title ?? activeAlbum.album ?? albumKey}
            </div>
            {meta && <div className="ft-card-sub">{meta}</div>}
          </div>
          {!albumOwned && (
            <button
              type="button"
              className={`btn ${albumLocked ? 'btn-surface' : 'btn-primary'}`}
              disabled={albumLocked}
              onClick={() => void handleGetAlbum()}
            >
              {albumLocked ? <Check size={14} /> : <Download size={14} />}
              {localAlbumState ? requestStateLabel(localAlbumState) : 'Get Album'}
            </button>
          )}
          <button type="button" className="btn btn-surface" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="ft-modal-body">
          {loading && <div className="ft-empty">Loading tracklist...</div>}
          {!loading && error && <div className="ft-empty">{error}</div>}
          {!loading && !error && tracks.length === 0 && (
            <div className="ft-empty">No tracks returned by Deezer.</div>
          )}
          {!loading && !error && tracks.length > 0 && (
            <div className="ft-list">
              {tracks.map((tr, idx) => {
                const tid = String(tr.id);
                const owned = isInLibrary(tr);
                const tState = trackStates[tid];
                const tLocked = isRequestLocked(tState);
                const isPlaying = playingTrackId === tid;
                return (
                  <div key={tid} className="ft-row">
                    <div className="ft-row-info" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ opacity: 0.55, width: 22, textAlign: 'right', fontSize: '0.82rem' }}>
                        {tr.position ?? idx + 1}
                      </span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="ft-card-title">{tr.title ?? tid}</div>
                        <div className="ft-card-sub">
                          {[tr.artist, formatDuration(tr.duration)].filter(Boolean).join(' · ')}
                        </div>
                        {isPlaying && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                            <input
                              type="range"
                              min={0}
                              max={Math.max(1, Math.floor(previewProgress.duration))}
                              value={Math.floor(previewProgress.current)}
                              onChange={e => seekPreview(Number(e.target.value))}
                              style={{ flex: 1, accentColor: '#34d399', cursor: 'pointer' }}
                              aria-label="Preview position"
                            />
                            <span style={{ fontSize: '0.72rem', opacity: 0.7, whiteSpace: 'nowrap' }}>
                              {formatDuration(previewProgress.current) || '0:00'} / {formatDuration(previewProgress.duration)}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="ft-card-actions" style={{ marginTop: 0 }}>
                      {tr.preview && (
                        <button
                          type="button"
                          className="btn btn-surface"
                          onClick={() => togglePreview(tid, tr.preview)}
                          title={isPlaying ? 'Stop preview' : 'Play 30s preview'}
                        >
                          {isPlaying ? <Square size={12} /> : <Play size={12} />}
                        </button>
                      )}
                      {owned ? (
                        <span className="ft-badge in-lib">In library</span>
                      ) : (
                        <button
                          type="button"
                          className={`btn ${tLocked ? 'btn-surface' : 'btn-primary'}`}
                          disabled={tLocked}
                          onClick={() => void handleGetTrack(tr)}
                        >
                          {tLocked ? <Check size={12} /> : <Download size={12} />}
                          {tState ? requestStateLabel(tState) : 'Get'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
