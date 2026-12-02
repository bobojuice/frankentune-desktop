import { describe, expect, it, beforeEach, vi } from 'vitest';
import { getEngineUrl, setEngineUrl } from './api';
import { useFrankentuneDislikesStore } from './dislikesStore';
import { getOwnedTracks, getTotalTracks, isInLibrary, isPartialLibrary } from './types';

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
});
