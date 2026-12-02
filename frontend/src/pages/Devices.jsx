import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Screen from "../components/Screen.jsx";
import BackButton from "../components/BackButton.jsx";
import Button from "../components/Button.jsx";
import { getSessions, logoutOthers, revokeSession } from "../lib/api.js";

// "2026-10-31T09:30:00Z" -> "5 min ago"
function timeAgo(iso) {
  const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "Active now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return new Date(iso).toLocaleDateString();
}

// "Active Sessions": every device logged in to this account, with a way to log any out.
export default function Devices() {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState(null);
  const [error, setError] = useState("");

  function fail(err) {
    if (err.status === 401) navigate("/welcome", { replace: true });
    else setError(err.message);
  }

  useEffect(() => {
    getSessions().then(setSessions).catch(fail);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function revoke(id) {
    try {
      await revokeSession(id);
      setSessions((list) => list.filter((s) => s.id !== id));
    } catch (err) {
      fail(err);
    }
  }

  async function revokeOthers() {
    if (!window.confirm("Log out of all other devices?")) return;
    try {
      await logoutOthers();
      setSessions((list) => list.filter((s) => s.current));
    } catch (err) {
      fail(err);
    }
  }

  const hasOthers = sessions?.some((s) => !s.current);

  return (
    <Screen>
      <BackButton to="/settings" />
      <h1 className="mt-6 text-2xl font-bold">Devices</h1>
      <p className="mt-1 text-sm text-usmo-muted">Where you're logged in</p>

      {error && <p className="mt-3 text-sm text-usmo-error">{error}</p>}
      {!sessions && !error && <p className="mt-6 text-sm text-usmo-muted">Loading...</p>}

      <div className="mt-6 space-y-3">
        {sessions?.map((s) => (
          <div
            key={s.id}
            className="flex items-center gap-3 rounded-usmo border border-usmo-line bg-usmo-surface p-4"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{s.device}</p>
              <p className="text-xs text-usmo-muted">{timeAgo(s.last_used_at)}</p>
            </div>
            {s.current ? (
              <span className="rounded-full bg-usmo-red/20 px-3 py-1 text-xs text-usmo-accent">This device</span>
            ) : (
              <button
                type="button"
                onClick={() => revoke(s.id)}
                className="rounded-usmo border border-usmo-line px-3 py-1.5 text-xs hover:bg-usmo-raised"
              >
                Log out
              </button>
            )}
          </div>
        ))}
      </div>

      {hasOthers && (
        <div className="mt-6">
          <Button variant="secondary" onClick={revokeOthers}>
            Log out all other devices
          </Button>
        </div>
      )}
    </Screen>
  );
}
