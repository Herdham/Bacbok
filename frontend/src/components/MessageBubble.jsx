import Ticks from "./Ticks.jsx";
import VoiceBubble from "./VoiceBubble.jsx";
import { useSwipeReply } from "../lib/useSwipeReply.js";
import { formatClock, formatDay } from "../lib/time.js";

// What a reply quote and the reply bar show for a message.
export const snippet = (m) => (m.kind === "voice" ? "🎤 Voice message" : m.body || "🚫 Message deleted");

// In groups every sender gets their own colour for their name.
const NAME_COLORS = ["#f06595", "#fd7e14", "#ae3ec9", "#4c6ef5", "#12b886", "#fa5252", "#40c057", "#15aabf"];
const colorOf = (id = "") => NAME_COLORS[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % NAME_COLORS.length];

// One message: the day pill (if a new day starts), then either a centred system line
// ("Musa added Aisha") or a bubble with tail, sender name (groups), reply quote,
// text or voice note, time and ticks. Swipe the bubble right to reply to it.
export default function MessageBubble({
  m,
  prev,
  meId,
  nameOf,
  isGroup,
  minRead,
  minDelivered,
  selectedId,
  onSelect,
  onReply,
  onJump,
  onRetry,
}) {
  // Hooks must run for every message, so this comes before the system-line shortcut below.
  const swipe = useSwipeReply(m.id != null && m.kind !== "system" && !m.deleted, () => onReply(m));

  const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString();
  const dayPill = newDay && (
    <div className="my-3 flex justify-center">
      <span className="rounded-lg bg-usmo-bubble-in px-3 py-1 text-xs text-usmo-secondary shadow-card">
        {formatDay(m.created_at)}
      </span>
    </div>
  );

  if (m.kind === "system") {
    return (
      <div>
        {dayPill}
        <div className="my-2 flex justify-center">
          <span className="max-w-[88%] rounded-lg bg-usmo-bubble-in/80 px-3 py-1 text-center text-xs text-usmo-secondary">
            {m.body}
          </span>
        </div>
      </div>
    );
  }

  const first = newDay || prev.kind === "system" || prev.sender_id !== m.sender_id; // the first bubble of a run gets the tail
  const mine = m.sender_id === meId;
  const status = m.id != null && m.id <= minRead ? "read" : m.id != null && m.id <= minDelivered ? "delivered" : "sent";
  const isSelected = selectedId != null && selectedId === m.id;
  const quoteName = (q) => (q.sender_id === meId ? "You" : nameOf(q.sender_id));

  return (
    <div>
      {dayPill}
      <div id={`msg-${m.id}`} className={`flex ${mine ? "justify-end" : "justify-start"} ${first ? "mt-2" : "mt-0.5"}`}>
        <div
          className="relative max-w-[84%]"
          style={{
            transform: `translateX(${swipe.dx}px)`,
            transition: swipe.dx ? "none" : "transform 160ms ease-out",
            touchAction: "pan-y", // up/down still scrolls the chat; left/right is ours
          }}
          {...swipe.handlers}
        >
          {/* The reply arrow that appears while you drag */}
          <span
            className="pointer-events-none absolute -left-11 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-usmo-bubble-in text-usmo-accent shadow-card"
            style={{ opacity: Math.min(swipe.dx / swipe.threshold, 1) }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 14L4 9l5-5" />
              <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
            </svg>
          </span>

          <div
            onClick={() => {
              if (!swipe.justSwiped.current) onSelect(m);
            }}
            className={`relative rounded-lg px-2.5 pb-1 pt-1.5 shadow-card ${
              mine ? "bg-usmo-bubble-out text-white" : "bg-usmo-bubble-in text-usmo-text"
            } ${first ? (mine ? "rounded-tr-none" : "rounded-tl-none") : ""} ${
              isSelected ? "ring-2 ring-usmo-highlight" : ""
            }`}
          >
            {first && (
              <svg
                width="8"
                height="13"
                viewBox="0 0 8 13"
                fill="currentColor"
                className={`absolute top-0 ${
                  mine ? "-right-[7px] text-usmo-bubble-out" : "-left-[7px] text-usmo-bubble-in"
                }`}
              >
                <path d={mine ? "M0 0h8L0 13z" : "M8 0H0l8 13z"} />
              </svg>
            )}

            {isGroup && !mine && first && (
              <p className="mb-0.5 text-xs font-semibold" style={{ color: colorOf(m.sender_id) }}>
                {nameOf(m.sender_id)}
              </p>
            )}

            {m.reply_to && !m.deleted && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onJump(m.reply_to.id);
                }}
                className={`mb-1.5 block w-full rounded-md border-l-4 px-2 py-1 text-left text-xs ${
                  mine ? "border-white/70 bg-black/20" : "border-usmo-highlight bg-black/10"
                }`}
              >
                <span className={`block font-semibold ${mine ? "text-white" : "text-usmo-accent"}`}>
                  {quoteName(m.reply_to)}
                </span>
                <span className="line-clamp-2 opacity-80">{snippet(m.reply_to)}</span>
              </button>
            )}

            {m.deleted ? (
              <p className="text-base italic opacity-70">🚫 This message was deleted</p>
            ) : m.kind === "voice" ? (
              <VoiceBubble url={m.media_url} durationMs={m.duration_ms || 0} />
            ) : (
              <p className="whitespace-pre-wrap break-words text-base leading-snug">{m.body}</p>
            )}

            <p className={`mt-0.5 flex items-center justify-end gap-1 text-[11px] ${mine ? "text-white/70" : "text-usmo-muted"}`}>
              {m.pending ? "Sending..." : formatClock(m.created_at)}
              {mine && !m.pending && !m.failed && <Ticks status={status} onBubble />}
            </p>
          </div>

          {m.failed && (
            <button type="button" onClick={() => onRetry(m)} className="mt-1 block w-full text-right text-xs text-usmo-error">
              Not sent. Tap to retry
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
