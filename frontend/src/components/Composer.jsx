import { snippet } from "./MessageBubble.jsx";
import { formatDuration } from "../lib/time.js";

const Icon = ({ children, size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
);
const roundBtn =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-usmo-red to-usmo-deep text-white shadow-red disabled:opacity-40";
const safeBottom = { paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom, 0px))" };

// Everything at the bottom of a chat:
//   the Reply/Copy bar for a tapped message, the "replying to" preview,
//   and either the text box (send or microphone button) or the recording bar.
export default function Composer({
  rec,
  text,
  onType,
  onSend,
  onStartRecording,
  onSendRecording,
  selected,
  onReply,
  onCopy,
  onClearSelected,
  onDelete,
  onReport,
  canReport,
  replyTo,
  replyName,
  onClearReply,
  inputRef,
}) {
  return (
    <>
      {selected && !rec.recording && (
        <div className="flex items-center justify-around border-t border-usmo-line bg-usmo-surface px-3 py-2 text-sm">
          {!selected.deleted && (
            <button type="button" onClick={onReply} className="px-3 py-1 font-semibold text-usmo-accent">
              Reply
            </button>
          )}
          {!selected.deleted && selected.kind === "text" && (
            <button type="button" onClick={onCopy} className="px-3 py-1 font-semibold text-usmo-accent">
              Copy
            </button>
          )}
          <button type="button" onClick={onDelete} className="px-3 py-1 font-semibold text-usmo-error">
            Delete
          </button>
          {canReport && !selected.deleted && (
            <button type="button" onClick={onReport} className="px-3 py-1 font-semibold text-usmo-accent">
              Report
            </button>
          )}
          <button type="button" onClick={onClearSelected} className="px-4 py-1 text-usmo-muted">
            Cancel
          </button>
        </div>
      )}

      {replyTo && (
        <div className="flex items-center gap-2 border-t border-usmo-line bg-usmo-surface px-3 py-2">
          <div className="min-w-0 flex-1 border-l-4 border-usmo-highlight pl-2 text-xs">
            <p className="font-semibold text-usmo-accent">{replyName}</p>
            <p className="truncate text-usmo-muted">{snippet(replyTo)}</p>
          </div>
          <button type="button" onClick={onClearReply} aria-label="Cancel reply" className="p-2 text-usmo-muted">
            <Icon size={18}>
              <path d="M18 6L6 18M6 6l12 12" />
            </Icon>
          </button>
        </div>
      )}

      {rec.recording ? (
        <div className="flex items-center gap-3 border-t border-usmo-line bg-usmo-bg px-3 pt-3" style={safeBottom}>
          <button
            type="button"
            onClick={rec.cancel}
            aria-label="Cancel recording"
            className="flex h-11 w-11 items-center justify-center rounded-full text-usmo-muted hover:bg-usmo-raised"
          >
            <Icon>
              <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
            </Icon>
          </button>
          <div className="flex flex-1 items-center gap-2">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-usmo-highlight" />
            <span className="text-sm tabular-nums">{formatDuration(rec.ms)}</span>
            <span className="text-xs text-usmo-muted">Recording...</span>
          </div>
          <button type="button" onClick={onSendRecording} aria-label="Send voice message" className={roundBtn}>
            <Icon>
              <path d="M5 12h14M13 6l6 6-6 6" />
            </Icon>
          </button>
        </div>
      ) : (
        <form onSubmit={onSend} className="flex items-center gap-2 border-t border-usmo-line bg-usmo-bg px-3 pt-3" style={safeBottom}>
          <input
            ref={inputRef}
            value={text}
            onChange={onType}
            placeholder="Type a message..."
            enterKeyHint="send"
            autoComplete="off"
            className="min-w-0 flex-1 rounded-full border border-usmo-line bg-usmo-field px-4 py-3 text-base outline-none placeholder:text-usmo-muted focus:border-usmo-red"
          />
          {text.trim() ? (
            <button type="submit" aria-label="Send" className={roundBtn}>
              <Icon>
                <path d="M5 12h14M13 6l6 6-6 6" />
              </Icon>
            </button>
          ) : (
            <button type="button" onClick={onStartRecording} aria-label="Record voice message" className={roundBtn}>
              <Icon>
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3" />
              </Icon>
            </button>
          )}
        </form>
      )}
    </>
  );
}
