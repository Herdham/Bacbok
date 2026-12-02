import { useState } from "react";
import ReportSheet from "./ReportSheet.jsx";
import { blockUser, unblockUser } from "../lib/api.js";

// The three dots on someone else's profile: Block / Unblock and Report.
export default function ProfileMenu({ profile, onChanged }) {
  const [open, setOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [error, setError] = useState("");

  async function toggleBlock() {
    setOpen(false);
    const verb = profile.blocked_by_me ? "Unblock" : "Block";
    const warning = profile.blocked_by_me
      ? ""
      : " They won't be able to message you or find you, and any connection between you ends.";
    if (!window.confirm(`${verb} ${profile.display_name}?${warning}`)) return;
    try {
      if (profile.blocked_by_me) await unblockUser(profile.id);
      else await blockUser(profile.id);
      onChanged();
    } catch (err) {
      setError(err.message);
    }
  }

  const item = "block w-full px-4 py-3 text-left text-sm hover:bg-usmo-raised";
  return (
    <div className="relative">
      <button
        type="button"
        aria-label="More options"
        onClick={() => setOpen((o) => !o)}
        className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-usmo-raised"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="12" cy="5" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="12" cy="19" r="1.8" />
        </svg>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-20 mt-1 w-48 overflow-hidden rounded-usmo border border-usmo-line bg-usmo-surface shadow-card">
            <button type="button" onClick={toggleBlock} className={`${item} text-usmo-error`}>
              {profile.blocked_by_me ? "Unblock" : "Block"}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setReporting(true);
              }}
              className={item}
            >
              Report
            </button>
          </div>
        </>
      )}

      {error && <p className="absolute right-0 top-11 w-56 text-right text-xs text-usmo-error">{error}</p>}
      {reporting && (
        <ReportSheet userId={profile.id} userName={profile.display_name} onClose={() => setReporting(false)} />
      )}
    </div>
  );
}
