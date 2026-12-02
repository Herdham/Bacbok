import { useEffect, useRef, useState } from "react";
import { formatDuration } from "../lib/time.js";

let playing = null; // only ONE voice note plays at a time

// A voice note: play/pause, a progress bar and the time.
// (Recordings from the browser don't carry their length, so we use the duration we measured.)
export default function VoiceBubble({ url, durationMs }) {
  const audioRef = useRef(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  useEffect(
    () => () => {
      audioRef.current?.pause();
      if (playing === audioRef.current) playing = null;
    },
    []
  );

  function toggle() {
    if (!url) return; // still uploading
    let a = audioRef.current;
    if (!a) {
      a = new Audio(url);
      audioRef.current = a;
      a.ontimeupdate = () => setElapsed(a.currentTime * 1000);
      a.onplay = () => setIsPlaying(true);
      a.onpause = () => setIsPlaying(false);
      a.onended = () => {
        setIsPlaying(false);
        setElapsed(0);
        if (playing === a) playing = null;
      };
    }
    if (a.paused) {
      if (playing && playing !== a) playing.pause();
      playing = a;
      a.play().catch(() => setIsPlaying(false));
    } else {
      a.pause();
    }
  }

  const progress = Math.min(1, elapsed / Math.max(durationMs, 1));

  return (
    <div className="flex w-56 items-center gap-3 py-1">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          toggle();
        }}
        disabled={!url}
        aria-label={isPlaying ? "Pause" : "Play"}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/20 disabled:opacity-50"
      >
        {isPlaying ? (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
            <rect x="6" y="5" width="4" height="14" rx="1" />
            <rect x="14" y="5" width="4" height="14" rx="1" />
          </svg>
        ) : (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
            <path d="M8 5v14l11-7z" />
          </svg>
        )}
      </button>
      <div className="min-w-0 flex-1">
        <div className="relative h-1 rounded-full bg-current/25">
          <div className="absolute inset-y-0 left-0 rounded-full bg-current" style={{ width: `${progress * 100}%` }} />
          <div
            className="absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full bg-current"
            style={{ left: `calc(${progress * 100}% - 6px)` }}
          />
        </div>
        <p className="mt-1.5 text-xs tabular-nums opacity-80">
          {formatDuration(isPlaying || elapsed ? elapsed : durationMs)}
        </p>
      </div>
    </div>
  );
}
