import { Link } from "react-router-dom";
import Avatar from "./Avatar.jsx";
import BackButton from "./BackButton.jsx";
import { formatLastSeen } from "../lib/time.js";

// The top bar of a chat. 1:1 chat: the person, their green dot and "Online" / "last seen".
// Group: the group name and "N members" (or who is typing). Tap it to open the profile / group info.
export default function ChatHeader({ chatId, info, pres, typingNames, onCall }) {
  if (!info) {
    return (
      <header className="flex items-center gap-2 border-b border-usmo-line bg-usmo-bg px-3 py-3">
        <BackButton to="/chats" />
      </header>
    );
  }

  const group = info.kind === "group";
  const to = group ? `/chat/${chatId}/info` : `/u/${info.other.id}`;
  const dot = !group && pres?.visible ? (pres.online ? "online" : "offline") : undefined;
  const typing = typingNames.length > 0;

  let status = "";
  if (typing) {
    status = group
      ? `${typingNames.join(", ")} ${typingNames.length > 1 ? "are" : "is"} typing...`
      : "typing...";
  } else if (group) {
    status = `${info.members.length} members`;
  } else if (pres?.visible) {
    status = pres.online ? "Online" : formatLastSeen(pres.last_seen);
  } else if (info.other.username) {
    status = `@${info.other.username}`;
  }
  const live = typing || (!group && pres?.visible && pres.online);

  return (
    <header className="flex items-center gap-2 border-b border-usmo-line bg-usmo-bg px-3 py-3">
      <BackButton to="/chats" />
      <Link to={to} className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar name={info.title} src={group ? null : info.other.avatar_url} size={44} status={dot} />
        <div className="min-w-0">
          <p className="truncate text-base font-semibold">{info.title}</p>
          <p className={`h-4 truncate text-xs ${live ? "text-usmo-success" : "text-usmo-muted"}`}>{status}</p>
        </div>
      </Link>
      {!group && info.can_send && onCall && (
        <div className="flex shrink-0 gap-1">
          <button type="button" aria-label="Voice call" onClick={() => onCall(false)} className="flex h-10 w-10 items-center justify-center rounded-full text-usmo-accent hover:bg-usmo-raised">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
            </svg>
          </button>
          <button type="button" aria-label="Video call" onClick={() => onCall(true)} className="flex h-10 w-10 items-center justify-center rounded-full text-usmo-accent hover:bg-usmo-raised">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M23 7l-7 5 7 5V7z" />
              <rect x="1" y="5" width="15" height="14" rx="2" />
            </svg>
          </button>
        </div>
      )}
    </header>
  );
}
