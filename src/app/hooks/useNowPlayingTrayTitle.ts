import { useEffect } from 'react';
import { setTrayTooltip } from '@/lib/api/tray';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type { Track } from '@/lib/media/trackTypes';

/**
 * Keep `document.title`, the OS window title, and the tray tooltip in sync
 * with the currently playing track. Tray tooltip uses an en-dash separator
 * (` – `) and tags playback state for the tray badge.
 */
export function useNowPlayingTrayTitle(currentTrack: Track | null, isPlaying: boolean): void {
  useEffect(() => {
    const fn = async () => {
      try {
        const appWindow = getCurrentWindow();
        if (currentTrack) {
          const title = `${currentTrack.artist} - ${currentTrack.title} | Frankentune`;
          document.title = title;
          await appWindow.setTitle(title);
          await setTrayTooltip({
            tooltip: `${currentTrack.artist} – ${currentTrack.title}`,
            playbackState: isPlaying ? 'play' : 'pause',
          }).catch(() => {});
        } else {
          document.title = 'Frankentune';
          await appWindow.setTitle('Frankentune');
          await setTrayTooltip({
            tooltip: '',
            playbackState: 'stop',
          }).catch(() => {});
        }
      } catch {
        // Ignore Tauri IPC failures — title sync is best-effort.
      }
    };
    fn();
  }, [currentTrack, isPlaying]);
}
