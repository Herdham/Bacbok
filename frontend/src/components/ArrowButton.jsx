// The round "continue" button from the Telegram-style screens.
// It sits right under the fields, so it is always visible above the keyboard.
export default function ArrowButton({ loading = false, ...props }) {
  return (
    <button
      type="submit"
      aria-label="Continue"
      className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-b from-usmo-red to-usmo-deep text-white shadow-lg shadow-usmo-red/20 transition hover:brightness-110 active:brightness-90 disabled:cursor-not-allowed disabled:opacity-40"
      {...props}
    >
      {loading ? (
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
      ) : (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      )}
    </button>
  );
}
