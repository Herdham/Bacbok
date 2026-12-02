import { useMemo, useState } from "react";
import { COUNTRIES, flagOf } from "../lib/countries.js";

// Full-screen "Choose a country" list with search (type a name OR a code like 234).
export default function CountryPicker({ onSelect, onClose }) {
  const [query, setQuery] = useState("");

  const list = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^\+/, "");
    if (!q) return COUNTRIES;
    return COUNTRIES.filter((c) => c.name.toLowerCase().includes(q) || c.dial.startsWith(q));
  }, [query]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-usmo-bg">
      <div className="flex items-center gap-2 border-b border-usmo-line px-3 py-3">
        <button
          type="button"
          onClick={onClose}
          aria-label="Back"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-usmo-raised"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search country or code"
          className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-usmo-muted"
        />
      </div>

      <ul className="flex-1 overflow-y-auto">
        {list.map((c) => (
          <li key={c.iso}>
            <button
              type="button"
              onClick={() => onSelect(c)}
              className="flex w-full items-center gap-4 px-5 py-4 text-left hover:bg-usmo-raised"
            >
              <span className="text-2xl">{flagOf(c.iso)}</span>
              <span className="flex-1 text-sm">{c.name}</span>
              <span className="text-sm text-usmo-accent">+{c.dial}</span>
            </button>
          </li>
        ))}
        {list.length === 0 && (
          <li className="px-5 py-8 text-center text-sm text-usmo-muted">No country found</li>
        )}
      </ul>
    </div>
  );
}
