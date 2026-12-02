import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Screen from "../components/Screen.jsx";
import Avatar from "../components/Avatar.jsx";
import Button from "../components/Button.jsx";
import Ticks from "../components/Ticks.jsx";
import { useChat } from "../lib/chat.jsx";
import { formatDuration, formatListTime } from "../lib/time.js";

const iconBtn = "flex h-10 w-10 items-center justify-center rounded-full";

// What the grey line under a chat's name says.
function previewOf(c) {
  const lm = c.last_message;
  if (lm.deleted) return "🚫 This message was deleted";
  if (lm.kind === "system") return lm.body;
  const text = lm.kind === "voice" ? `🎤 ${formatDuration(lm.duration_ms || 0)}` : lm.body;
  // In groups, say who wrote it (my own messages show ticks instead).
  if (c.kind === "group" && !lm.mine) return `${(lm.sender_name || "Someone").split(" ")[0]}: ${text}`;
  return text;
}

// The Chats tab: search, All / Unread / Groups filters, and the list with dots and ticks.
export default function Chats() {
  const navigate = useNavigate();
  const { conversations, loaded, connected, presence, requestCount } = useChat();
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");

  const unreadChats = conversations.filter((c) => c.unread_count > 0).length;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^@/, "");
    return conversations.filter(
      (c) =>
        (filter === "all" || (filter === "unread" && c.unread_count > 0) || (filter === "groups" && c.kind === "group")) &&
        (!q || c.title.toLowerCase().includes(q) || (c.other?.username || "").includes(q))
    );
  }, [conversations, filter, query]);

  const pill = (active) =>
    `rounded-full px-4 py-1.5 text-xs font-semibold ${
      active ? "bg-usmo-red text-white" : "border border-usmo-line text-usmo-muted"
    }`;

  return (
    <Screen className="pb-28">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Chats</h1>
        <div className="flex items-center gap-2">
          {loaded && !connected && <span className="text-xs text-usmo-muted">Connecting...</span>}
          <Link to="/groups/new" aria-label="New group" className={`${iconBtn} border border-usmo-line text-usmo-accent`}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          </Link>
          <Link to="/people" aria-label="New chat" className={`${iconBtn} bg-usmo-red text-white shadow-red`}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </Link>
        </div>
      </div>

      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search conversations"
        className="mt-5 w-full rounded-usmo border border-usmo-line bg-usmo-field px-4 py-3 text-sm outline-none placeholder:text-usmo-muted focus:border-usmo-red"
      />

      <div className="mt-4 flex gap-2 overflow-x-auto whitespace-nowrap">
        <button type="button" onClick={() => setFilter("all")} className={pill(filter === "all")}>All</button>
        <button type="button" onClick={() => setFilter("unread")} className={pill(filter === "unread")}>
          Unread{unreadChats > 0 ? ` (${unreadChats})` : ""}
        </button>
        <button type="button" onClick={() => setFilter("groups")} className={pill(filter === "groups")}>Groups</button>
        {/* Not a filter: opens the requests screen. The number is how many people are waiting. */}
        <button type="button" onClick={() => navigate("/people/requests")} className={`${pill(false)} flex items-center gap-1.5`}>
          Requests
          {requestCount > 0 && (
            <span className="min-w-[18px] rounded-full bg-usmo-highlight px-1 text-center text-[11px] font-bold leading-[18px] text-white">
              {requestCount > 99 ? "99+" : requestCount}
            </span>
          )}
        </button>
      </div>

      {loaded && conversations.length === 0 && (
        <div className="mt-20 flex flex-col items-center text-center">
          <p className="text-lg font-semibold">No conversations yet</p>
          <p className="mt-1 text-sm text-usmo-muted">Start a chat or find people to talk to.</p>
          <div className="mt-6 w-full max-w-[220px]">
            <Button onClick={() => navigate("/people")}>Start Chat</Button>
          </div>
        </div>
      )}
      {!loaded && <p className="mt-10 text-center text-sm text-usmo-muted">Loading...</p>}
      {loaded && conversations.length > 0 && shown.length === 0 && (
        <p className="mt-10 text-center text-sm text-usmo-muted">No chats match.</p>
      )}

      <div className="mt-3">
        {shown.map((c) => {
          const lm = c.last_message;
          const unread = c.unread_count > 0;
          const tick = lm.id <= c.read_by_all ? "read" : lm.id <= c.delivered_to_all ? "delivered" : "sent";
          const pres = c.other ? presence[c.other.id] ?? c.other.presence : null;
          const dot = pres?.visible ? (pres.online ? "online" : "offline") : undefined;
          return (
            <Link key={c.id} to={`/chat/${c.id}`} className="flex items-center gap-3 rounded-usmo px-2 py-3 hover:bg-usmo-raised">
              <Avatar name={c.title} src={c.avatar_url} size={52} status={dot} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="truncate text-base font-semibold">{c.title}</p>
                  <span className={`shrink-0 text-xs ${unread ? "font-semibold text-usmo-highlight" : "text-usmo-muted"}`}>
                    {formatListTime(lm.created_at)}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {lm.mine && lm.kind !== "system" && <Ticks status={tick} className="shrink-0 text-usmo-muted" />}
                    <p className={`truncate text-sm ${unread ? "text-usmo-text" : "text-usmo-muted"}`}>{previewOf(c)}</p>
                  </div>
                  {unread && (
                    <span className="min-w-[20px] shrink-0 rounded-full bg-usmo-highlight px-1.5 text-center text-[11px] font-bold leading-5 text-white">
                      {c.unread_count > 99 ? "99+" : c.unread_count}
                    </span>
                  )}
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </Screen>
  );
}
