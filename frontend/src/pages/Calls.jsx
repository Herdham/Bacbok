import { useEffect, useState } from "react";
import Screen from "../components/Screen.jsx";
import Avatar from "../components/Avatar.jsx";
import { getCalls } from "../lib/api.js";
import { useCall } from "../lib/call.jsx";
import { formatDuration, formatListTime } from "../lib/time.js";

const Icon = ({ children }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
);

// The Calls tab: Recent and Missed, with call-back buttons.
export default function Calls() {
  const { call, startCall } = useCall();
  const [list, setList] = useState(null);
  const [tab, setTab] = useState("recent");

  // Load, and reload every time a call finishes.
  useEffect(() => {
    if (call.status === "idle") getCalls().then(setList).catch(() => setList((l) => l ?? []));
  }, [call.status]);

  // Missed = someone called me and I never talked to them.
  const isMissed = (c) => !c.outgoing && (c.status === "missed" || c.status === "cancelled");
  const shown = (list || []).filter((c) => tab === "recent" || isMissed(c));

  const pill = (active) =>
    `flex-1 rounded-full py-2 text-sm font-semibold ${active ? "bg-usmo-red text-white" : "text-usmo-muted"}`;

  function describe(c) {
    if (isMissed(c)) return { text: "Missed", color: "text-usmo-error" };
    if (c.status === "ended" && c.duration_s != null) {
      return { text: `${c.outgoing ? "Outgoing" : "Incoming"} · ${formatDuration(c.duration_s * 1000)}`, color: "text-usmo-muted" };
    }
    if (c.status === "declined") return { text: c.outgoing ? "Declined" : "You declined", color: "text-usmo-muted" };
    return { text: c.outgoing ? "No answer" : "Incoming", color: "text-usmo-muted" };
  }

  return (
    <Screen className="pb-28">
      <h1 className="text-2xl font-bold">Calls</h1>

      <div className="mt-5 flex gap-1 rounded-full border border-usmo-line bg-usmo-surface p-1">
        <button type="button" onClick={() => setTab("recent")} className={pill(tab === "recent")}>Recent</button>
        <button type="button" onClick={() => setTab("missed")} className={pill(tab === "missed")}>Missed</button>
      </div>

      {!list && <p className="mt-10 text-center text-sm text-usmo-muted">Loading...</p>}
      {list && shown.length === 0 && (
        <p className="mt-16 text-center text-sm text-usmo-muted">
          {tab === "missed" ? "No missed calls." : "No calls yet. Open a chat and tap the phone or video icon."}
        </p>
      )}

      <div className="mt-4">
        {shown.map((c) => {
          const d = describe(c);
          return (
            <div key={c.id} className="flex items-center gap-3 rounded-usmo px-2 py-3">
              <Avatar name={c.user.display_name} src={c.user.avatar_url} size={50} />
              <div className="min-w-0 flex-1">
                <p className={`truncate text-base font-semibold ${isMissed(c) ? "text-usmo-error" : ""}`}>{c.user.display_name}</p>
                <p className={`truncate text-xs ${d.color}`}>
                  {c.video ? "Video · " : ""}
                  {d.text} · {formatListTime(c.created_at)}
                </p>
              </div>
              <button type="button" aria-label="Voice call" onClick={() => startCall(c.user, false)} className="flex h-10 w-10 items-center justify-center rounded-full text-usmo-accent hover:bg-usmo-raised">
                <Icon>
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
                </Icon>
              </button>
              <button type="button" aria-label="Video call" onClick={() => startCall(c.user, true)} className="flex h-10 w-10 items-center justify-center rounded-full text-usmo-accent hover:bg-usmo-raised">
                <Icon>
                  <path d="M23 7l-7 5 7 5V7z" />
                  <rect x="1" y="5" width="15" height="14" rx="2" />
                </Icon>
              </button>
            </div>
          );
        })}
      </div>
    </Screen>
  );
}
