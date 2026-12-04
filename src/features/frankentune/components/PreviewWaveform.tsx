import { useEffect, useMemo, useRef, useState } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { commands } from '@/generated/bindings';

const BAR_COUNT = 56;
const peakCache = new Map<string, number[]>();

function fallbackPeaks(seed: string): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < BAR_COUNT; i++) {
    h ^= i + 1;
    h = Math.imul(h, 16777619);
    const v = ((h >>> 0) % 100) / 100;
    const env = Math.sin(((i + 1) / (BAR_COUNT + 1)) * Math.PI);
    bars.push(Math.max(0.16, Math.min(0.95, 0.2 + v * 0.65 * (0.45 + 0.55 * env))));
  }
  return bars;
}

async function computePeaksFromUrl(url: string): Promise<number[] | null> {
  const cached = peakCache.get(url);
  if (cached) return cached;

  try {
    let arrayBuf: ArrayBuffer;
    if (isTauri()) {
      const res = await commands.fetchUrlBytes(url);
      if (res.status === 'error') return null;
      const [bytes] = res.data;
      const u8 = new Uint8Array(bytes);
      arrayBuf = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
    } else {
      const res = await fetch(url);
      if (!res.ok) return null;
      arrayBuf = await res.arrayBuffer();
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    const ctx = new AudioCtx();
    try {
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      const channel = decoded.getChannelData(0);
      const blockSize = Math.max(1, Math.floor(channel.length / BAR_COUNT));
      const raw: number[] = [];
      let maxPeak = 0;
      for (let i = 0; i < BAR_COUNT; i++) {
        const start = i * blockSize;
        const end = Math.min(channel.length, start + blockSize);
        let sumSq = 0;
        const step = Math.max(1, Math.floor((end - start) / 64));
        let count = 0;
        for (let j = start; j < end; j += step) {
          const s = channel[j];
          sumSq += s * s;
          count++;
        }
        const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
        raw.push(rms);
        if (rms > maxPeak) maxPeak = rms;
      }
      const norm = maxPeak > 0 ? maxPeak : 1;
      const peaks = raw.map(v => Math.max(0.12, Math.min(1, v / norm)));
      peakCache.set(url, peaks);
      return peaks;
    } finally {
      void ctx.close().catch(() => {});
    }
  } catch {
    return null;
  }
}

function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

interface Props {
  previewUrl: string;
  currentTime: number;
  duration: number;
  onSeek: (seconds: number) => void;
}

export default function PreviewWaveform({ previewUrl, currentTime, duration, onSeek }: Props) {
  const placeholder = useMemo(() => fallbackPeaks(previewUrl), [previewUrl]);
  const [peaks, setPeaks] = useState<number[]>(() => peakCache.get(previewUrl) ?? placeholder);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const cached = peakCache.get(previewUrl);
    if (cached) {
      setPeaks(cached);
      return;
    }
    setPeaks(placeholder);
    void computePeaksFromUrl(previewUrl).then(result => {
      if (!cancelled && result) setPeaks(result);
    });
    return () => {
      cancelled = true;
    };
  }, [previewUrl, placeholder]);

  const safeDur = duration > 0 ? duration : 30;
  const ratio = Math.max(0, Math.min(1, currentTime / safeDur));

  const seekFromClientX = (clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSeek(pct * safeDur);
  };

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
      <div
        ref={containerRef}
        role="slider"
        tabIndex={0}
        aria-label="Preview waveform"
        aria-valuemin={0}
        aria-valuemax={Math.round(safeDur)}
        aria-valuenow={Math.round(currentTime)}
        onClick={e => seekFromClientX(e.clientX)}
        onKeyDown={e => {
          if (e.key === 'ArrowRight') onSeek(Math.min(safeDur, currentTime + 2));
          else if (e.key === 'ArrowLeft') onSeek(Math.max(0, currentTime - 2));
        }}
        style={{
          flex: 1,
          height: 24,
          display: 'flex',
          alignItems: 'center',
          gap: 1.5,
          cursor: 'pointer',
          padding: '2px 0',
          userSelect: 'none',
        }}
      >
        {peaks.map((amp, i) => {
          const barRatio = (i + 0.5) / peaks.length;
          const played = barRatio <= ratio;
          return (
            <span
              key={i}
              style={{
                flex: 1,
                height: `${Math.round(amp * 100)}%`,
                minHeight: 3,
                borderRadius: 1.5,
                background: played
                  ? 'var(--accent, #a78bfa)'
                  : 'rgba(255, 255, 255, 0.24)',
                transition: 'background 80ms linear',
              }}
            />
          );
        })}
      </div>
      <span style={{ fontSize: '0.72rem', opacity: 0.72, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
        {formatTime(currentTime)} / {formatTime(safeDur)}
      </span>
    </div>
  );
}
