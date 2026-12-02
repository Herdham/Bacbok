import { useRef, useState } from "react";
import Avatar from "./Avatar.jsx";
import { ApiError, deleteAvatar, uploadAvatar } from "../lib/api.js";
import { resizeToJpeg } from "../lib/image.js";

// Big round photo with a camera badge. Tap it to choose a picture from the gallery or camera.
// The photo uploads immediately; onChange(url) tells the page the new address (or null).
export default function PhotoPicker({ name, url, onChange, onError }) {
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);

  async function pick(e) {
    const file = e.target.files?.[0];
    e.target.value = ""; // lets the same photo be chosen again later
    if (!file) return;
    setBusy(true);
    try {
      const res = await uploadAvatar(await resizeToJpeg(file));
      onChange(res.avatar_url);
    } catch (err) {
      onError(err instanceof ApiError ? err : new Error("Couldn't read that image. Try a JPEG or PNG."));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await deleteAvatar();
      onChange(null);
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        disabled={busy}
        aria-label="Change photo"
        className="relative"
      >
        <Avatar name={name} src={url} size={96} />
        <span className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full border-2 border-usmo-bg bg-usmo-red text-white">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
            <circle cx="12" cy="13" r="4" />
          </svg>
        </span>
      </button>
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pick} />

      <div className="flex gap-4 text-sm">
        <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="text-usmo-accent">
          {busy ? "Uploading..." : url ? "Change photo" : "Add photo"}
        </button>
        {url && !busy && (
          <button type="button" onClick={remove} className="text-usmo-muted">
            Remove
          </button>
        )}
      </div>
    </div>
  );
}
