import { describe, expect, it, beforeEach, vi } from 'vitest';
import { getEngineUrl, setEngineUrl } from './api';
import { useFrankentuneDislikesStore } from './dislikesStore';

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
});
