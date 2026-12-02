const pad = (n) => String(n).padStart(2, "0");

// "2026-11-01T09:30:00Z" -> "09:30" in the person's own time zone
export const formatClock = (iso) => {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// For the chats list: today -> time, yesterday -> "Yesterday", this week -> "Mon", else "3 Oct"
export function formatListTime(iso) {
  const d = new Date(iso);
  const now = new Date();
  const dayStart = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((dayStart(now) - dayStart(d)) / 86400000);
  if (days <= 0) return formatClock(iso);
  if (days === 1) return "Yesterday";
  if (days < 7) return d.toLocaleDateString(undefined, { weekday: "short" });
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

// 83000 -> "1:23"
export function formatDuration(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${pad(total % 60)}`;
}

// The little pill between days in a chat: "Today", "Yesterday", "Monday", "3 October"
export function formatDay(iso) {
  const d = new Date(iso);
  const now = new Date();
  const dayStart = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((dayStart(now) - dayStart(d)) / 86400000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return d.toLocaleDateString(undefined, { weekday: "long" });
  return d.toLocaleDateString(undefined, {
    day: "numeric",
    month: "long",
    year: d.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

// "last seen today at 14:05" / "last seen yesterday at 21:30" / "last seen 3 Oct"
export function formatLastSeen(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  const dayStart = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((dayStart(now) - dayStart(d)) / 86400000);
  if (days <= 0) return `last seen today at ${formatClock(iso)}`;
  if (days === 1) return `last seen yesterday at ${formatClock(iso)}`;
  return `last seen ${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
}
