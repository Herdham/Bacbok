import { useCallback, useEffect, useRef, useState } from "react";

export const MAX_MS = 5 * 60 * 1000; // 5 minutes

// Picks a recording format this browser can make (Chrome: webm, Safari: mp4).
function pickMime() {
  const options = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
  return options.find((m) => window.MediaRecorder?.isTypeSupported?.(m)) || "";
}

// Records from the microphone.
//   start()  -> asks for the mic and begins (false if the user said no)
//   finish() -> stops and gives { blob, durationMs }
//   cancel() -> stops and throws the recording away
export function useRecorder() {
  const [recording, setRecording] = useState(false);
  const [ms, setMs] = useState(0);
  const recRef = useRef(null);
  const streamRef = useRef(null);
  const chunks = useRef([]);
  const startedAt = useRef(0);
  const timer = useRef(null);

  // Stops the microphone (the red recording dot in the browser goes away).
  const cleanup = useCallback(() => {
    clearInterval(timer.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    recRef.current = null;
    setRecording(false);
    setMs(0);
  }, []);

  const start = useCallback(async () => {
    if (recRef.current) return true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = pickMime();
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunks.current = [];
      rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      rec.start();
      recRef.current = rec;
      startedAt.current = Date.now();
      setRecording(true);
      setMs(0);
      timer.current = setInterval(() => setMs(Date.now() - startedAt.current), 200);
      return true;
    } catch {
      cleanup();
      return false;
    }
  }, [cleanup]);

  const finish = useCallback(
    () =>
      new Promise((resolve) => {
        const rec = recRef.current;
        if (!rec) return resolve(null);
        const durationMs = Date.now() - startedAt.current;
        rec.onstop = () => {
          const blob = new Blob(chunks.current, { type: rec.mimeType || "audio/webm" });
          cleanup();
          resolve({ blob, durationMs });
        };
        rec.stop();
      }),
    [cleanup]
  );

  const cancel = useCallback(() => {
    const rec = recRef.current;
    if (rec) {
      rec.onstop = null;
      try {
        rec.stop();
      } catch {
        /* already stopped */
      }
    }
    cleanup();
  }, [cleanup]);

  // Leaving the screen must always switch the microphone off.
  useEffect(() => cancel, [cancel]);

  return { recording, ms, start, finish, cancel };
}
