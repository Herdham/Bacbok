import { useMemo, useState } from "react";
import Avatar from "./Avatar.jsx";

// A searchable list with check circles. Used to pick people for a group.
export default function PeoplePicker({ people, selected, onToggle, max = 49 }) {
  const [query, setQuery] = useState("");

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^@/, "");
    if (!q) return people;
    return people.filter(
      (p) => (p.display_name || "").toLowerCase().includes(q) || (p.username || "").includes(q)
    );
  }, [people, query]);

  const full = selected.length >= max;

  return (
    <div>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search people"
        className="w-full rounded-usmo border border-usmo-line bg-usmo-field px-4 py-3 text-sm outline-none placeholder:text-usmo-muted focus:border-usmo-red"
      />
      <div className="mt-3 space-y-1">
        {shown.map((p) => {
          const on = selected.includes(p.id);
          return (
            <button
              key={p.id}
              type="button"
              disabled={!on && full}
              onClick={() => onToggle(p.id)}
              className="flex w-full items-center gap-3 rounded-usmo px-2 py-2.5 text-left hover:bg-usmo-raised disabled:opacity-40"
            >
              <Avatar name={p.display_name} src={p.avatar_url} size={44} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{p.display_name}</p>
                <p className="truncate text-xs text-usmo-muted">{p.username ? `@${p.username}` : "Bacbok user"}</p>
              </div>
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${
                  on ? "border-usmo-red bg-usmo-red text-white" : "border-usmo-line"
                }`}
              >
                {on && (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12l5 5L20 7" />
                  </svg>
                )}
              </span>
            </button>
          );
        })}
        {shown.length === 0 && (
          <p className="py-8 text-center text-sm text-usmo-muted">No one to show.</p>
        )}
      </div>
    </div>
  );
}
