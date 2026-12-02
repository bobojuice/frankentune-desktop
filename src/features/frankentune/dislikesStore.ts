import { create } from 'zustand';
import { frankentuneFetch } from './api';
import type { DislikeKind, PlaybackDislikes } from './types';

interface DislikesState {
  dislikes: PlaybackDislikes;
  loaded: boolean;
  syncing: boolean;
  loadDislikes: () => Promise<void>;
  toggleDislike: (kind: DislikeKind, itemId: string) => Promise<boolean>;
  isDisliked: (kind: DislikeKind, itemId?: string | null) => boolean;
}

const emptyDislikes: PlaybackDislikes = { track: [], album: [], artist: [] };

export const useFrankentuneDislikesStore = create<DislikesState>((set, get) => ({
  dislikes: emptyDislikes,
  loaded: false,
  syncing: false,

  loadDislikes: async () => {
    if (get().syncing) return;
    set({ syncing: true });
    try {
      const data = await frankentuneFetch<PlaybackDislikes>('/playback-dislikes');
      set({
        dislikes: {
          track: Array.isArray(data.track) ? data.track : [],
          album: Array.isArray(data.album) ? data.album : [],
          artist: Array.isArray(data.artist) ? data.artist : [],
        },
        loaded: true,
        syncing: false,
      });
    } catch {
      set({ syncing: false });
    }
  },

  toggleDislike: async (kind, itemId) => {
    const current = get().dislikes[kind].includes(itemId);
    const next = !current;
    // Optimistic update
    set(state => ({
      dislikes: {
        ...state.dislikes,
        [kind]: next
          ? Array.from(new Set([...state.dislikes[kind], itemId]))
          : state.dislikes[kind].filter(id => id !== itemId),
      },
    }));
    try {
      await frankentuneFetch('/playback-dislikes', {
        method: 'PUT',
        body: { kind, item_id: itemId, disliked: next },
      });
      return next;
    } catch (err) {
      // Revert on failure
      set(state => ({
        dislikes: {
          ...state.dislikes,
          [kind]: current
            ? Array.from(new Set([...state.dislikes[kind], itemId]))
            : state.dislikes[kind].filter(id => id !== itemId),
        },
      }));
      throw err;
    }
  },

  isDisliked: (kind, itemId) => {
    if (!itemId) return false;
    return get().dislikes[kind].includes(itemId);
  },
}));
