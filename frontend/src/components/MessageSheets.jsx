import { useState } from "react";
import ReportSheet from "./ReportSheet.jsx";
import { deleteMessage } from "../lib/api.js";

const HOURS_48 = 48 * 3600 * 1000;

// "Delete message?" with the choices WhatsApp gives:
//   Delete for me        -> only disappears from my phone (always possible)
//   Delete for everyone  -> only for my own messages, within 48 hours (the server checks too)
function DeleteSheet({ message, meId, onClose, onHide, onWipe }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const canWipe =
    message.sender_id === meId && !message.deleted && Date.now() - new Date(message.created_at).getTime() < HOURS_48;

  async function run(scope) {
    setBusy(true);
    setError("");
    try {
      await deleteMessage(message.id, scope);
      if (scope === "me") onHide(message.id);
      else onWipe(message.id);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const row = "w-full rounded-usmo px-4 py-3 text-left text-sm font-semibold hover:bg-usmo-raised disabled:opacity-50";
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60" onClick={onClose}>
      <div
        className="w-full max-w-sm rounded-t-2xl bg-usmo-bg p-4"
        style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom, 0px))" }}
        onClick={(e) => e.stopPropagation()}
      >
        <p className="px-4 pb-2 pt-1 text-sm text-usmo-muted">Delete message?</p>
        {canWipe && (
          <button type="button" disabled={busy} onClick={() => run("everyone")} className={`${row} text-usmo-error`}>
            Delete for everyone
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => run("me")} className={`${row} text-usmo-error`}>
          Delete for me
        </button>
        <button type="button" onClick={onClose} className={`${row} text-usmo-text`}>
          Cancel
        </button>
        {error && <p className="px-4 pt-1 text-xs text-usmo-error">{error}</p>}
      </div>
    </div>
  );
}

// Shows the right sheet for the tapped message: "delete" or "report".
export default function MessageSheets({ sheet, message, meId, onClose, onHide, onWipe }) {
  if (!sheet || !message) return null;
  if (sheet === "report") {
    return (
      <ReportSheet
        userId={message.sender_id}
        userName={message.sender_name || "this person"}
        messageId={message.id}
        onClose={onClose}
      />
    );
  }
  return <DeleteSheet message={message} meId={meId} onClose={onClose} onHide={onHide} onWipe={onWipe} />;
}
