import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Avatar from "./Avatar.jsx";
import { openDirect } from "../lib/api.js";

const primary =
  "rounded-usmo bg-gradient-to-b from-usmo-red to-usmo-deep text-white px-4 py-2 text-xs font-semibold disabled:opacity-50";
const pill = "rounded-full px-3 py-1 text-xs";

// One person in a list. Tap the name to open their profile. The right-hand side depends on
// person.action, which the SERVER decided from the connection rules:
//   message -> "Message" opens the chat | request -> "Request" | accept -> "Accept"
//   pending -> grey "Pending"
export default function PersonRow({ person, busy, onRequest, onAccept }) {
  const navigate = useNavigate();
  const [error, setError] = useState("");

  async function message() {
    setError("");
    try {
      const res = await openDirect(person.id);
      navigate(`/chat/${res.conversation_id}`);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div>
      <div className="flex items-center gap-3 rounded-usmo border border-usmo-line bg-usmo-surface p-3">
        <Link to={`/u/${person.id}`} className="flex min-w-0 flex-1 items-center gap-3">
          <Avatar name={person.display_name} src={person.avatar_url} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{person.display_name}</p>
            <p className="truncate text-xs text-usmo-muted">
              {person.username ? `@${person.username}` : "Bacbok user"}
            </p>
          </div>
        </Link>

        {person.action === "message" && (
          <button type="button" onClick={message} className={primary}>
            Message
          </button>
        )}
        {person.action === "request" && (
          <button type="button" disabled={busy} onClick={() => onRequest(person)} className={primary}>
            Request
          </button>
        )}
        {person.action === "accept" && (
          <button type="button" disabled={busy} onClick={() => onAccept(person)} className={primary}>
            Accept
          </button>
        )}
        {person.action === "pending" && (
          <span className={`${pill} bg-usmo-raised text-usmo-muted`}>Pending</span>
        )}
      </div>
      {error && <p className="mt-1 px-1 text-xs text-usmo-error">{error}</p>}
    </div>
  );
}
