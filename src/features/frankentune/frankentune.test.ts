import { describe, expect, it, beforeEach, vi } from 'vitest';
import { getEngineUrl, setEngineUrl } from './api';
import { useFrankentuneDislikesStore } from './dislikesStore';
import { getOwnedTracks, getTotalTracks, isInLibrary, isPartialLibrary } from './types';
import {
  buildRequestStateMap,
  isRequestLocked,
  requestButtonLabel,
  requestKey,
  requestStateLabel,
} from './requestState';

describe('Frankentune API & dislikes store', () => {
  beforeEach(() => {
    localStorage.clear();
    useFrankentuneDislikesStore.setState({
      dislikes: { track: [], album: [], artist: [] },
      loaded: false,
      syncing: false,
    });
  });

  it('persists and normalizes custom engine URL and migrates :9190 to :9181', () => {
    setEngineUrl('http://192.168.1.122:9181///');
    expect(getEngineUrl()).toBe('http://192.168.1.122:9181');
    setEngineUrl('http://192.168.1.122:9190');
    expect(getEngineUrl()).toBe('http://192.168.1.122:9181');
  });

  it('tracks disliked items in store', () => {
    useFrankentuneDislikesStore.setState({
      dislikes: { track: ['tr-1'], album: ['al-1'], artist: ['ar-1'] },
      loaded: true,
    });
    const st = useFrankentuneDislikesStore.getState();
    expect(st.isDisliked('track', 'tr-1')).toBe(true);
    expect(st.isDisliked('track', 'tr-2')).toBe(false);
    expect(st.isDisliked('album', 'al-1')).toBe(true);
    expect(st.isDisliked('artist', 'ar-1')).toBe(true);
    vi.restoreAllMocks();
  });

  it('interprets engine string and boolean library badges accurately', () => {
    expect(isInLibrary({ in_library: 'in_library' })).toBe(true);
    expect(isInLibrary({ in_library: 'not_in_library' })).toBe(false);
    expect(isInLibrary({ in_library: 'partial' })).toBe(false);
    expect(isInLibrary({ in_library: true })).toBe(true);
    expect(isInLibrary({ in_library: false })).toBe(false);

    expect(isPartialLibrary({ in_library: 'partial', tracks_have: 3, tracks_total: 10 })).toBe(true);
    expect(isPartialLibrary({ in_library: 'not_in_library' })).toBe(false);
    expect(isPartialLibrary({ in_library: 'in_library', partial: true })).toBe(false);
    expect(getOwnedTracks({ tracks_have: 3 })).toBe(3);
    expect(getTotalTracks({ tracks_total: 10 })).toBe(10);
  });

  it('maps request states and locks active/filed requests', () => {
    expect(requestStateLabel('downloading')).toBe('Downloading');
    expect(requestStateLabel('waiting_for_matcher')).toBe('Checking files');
    expect(requestStateLabel('wanted')).toBe('Waiting in line');
    expect(requestStateLabel('watching')).toBe('Watching Soulseek');
    expect(requestButtonLabel('wanted')).toBe('On the way');
    expect(requestButtonLabel('downloading')).toBe('Downloading');
    expect(requestButtonLabel('failed')).toBe('Retry');
    expect(isRequestLocked('queued')).toBe(true);
    expect(isRequestLocked('downloading')).toBe(true);
    expect(isRequestLocked('failed')).toBe(false);
    expect(isRequestLocked('cancelled')).toBe(false);

    const map = buildRequestStateMap([
      {
        id: 1,
        kind: 'album',
        source: 'deezer',
        source_id: '123',
        artist: 'A',
        album: 'B',
        state: 'downloading',
        created_by: 'u',
        created_at: '2026-12-01',
      },
      {
        id: 2,
        kind: 'album',
        source: 'deezer',
        source_id: '456',
        artist: 'C',
        album: 'D',
        state: 'cancelled',
        created_by: 'u',
        created_at: '2026-12-01',
      },
    ]);
    expect(map[requestKey('deezer', 'album', '123')]).toBe('downloading');
    expect(map[requestKey('deezer', 'album', '456')]).toBeUndefined();
  });
});
