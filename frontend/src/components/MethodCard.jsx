// A big tappable card: icon + title + small hint. Used on the "Choose method" screen.
export default function MethodCard({ icon, title, hint, onClick }) {
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-4 rounded-usmo border border-usmo-border bg-usmo-surface p-4 text-left transition hover:border-usmo-red hover:bg-usmo-raised"
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-usmo border border-usmo-line text-usmo-accent">
        {icon}
      </span>
      <span>
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-xs text-usmo-muted">{hint}</span>
      </span>
    </button>
  );
}
