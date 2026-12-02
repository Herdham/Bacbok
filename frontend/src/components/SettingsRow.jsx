import { Link } from "react-router-dom";

const Chevron = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-usmo-muted">
    <path d="M9 6l6 6-6 6" />
  </svg>
);

// One row in the Settings list. Give it "to" (a page) or "onClick" (an action).
// "soon" greys it out for screens we haven't built yet.
export default function SettingsRow({ label, hint, to, onClick, danger = false, soon = false }) {
  const body = (
    <>
      <span className="flex-1">
        <span className={`block text-sm ${danger ? "text-usmo-error" : ""}`}>{label}</span>
        {hint && <span className="block text-xs text-usmo-muted">{hint}</span>}
      </span>
      {soon ? <span className="text-xs text-usmo-muted">Soon</span> : !danger && Chevron}
    </>
  );
  const base = "flex w-full items-center gap-3 rounded-usmo border border-usmo-line bg-usmo-surface px-4 py-3.5 text-left";

  if (to && !soon) {
    return (
      <Link to={to} className={`${base} hover:bg-usmo-raised`}>
        {body}
      </Link>
    );
  }
  return (
    <button
      type="button"
      onClick={soon ? undefined : onClick}
      disabled={soon}
      className={`${base} ${soon ? "opacity-50" : "hover:bg-usmo-raised"}`}
    >
      {body}
    </button>
  );
}
