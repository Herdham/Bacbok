import { Link, useNavigate } from "react-router-dom";

const cls = "inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-usmo-raised";
const icon = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M15 18l-6-6 6-6" />
  </svg>
);

// With "to": goes to that route (works even if the page was opened from a link).
// Without "to": goes back to wherever the user came from (used on other people's profiles).
export default function BackButton({ to }) {
  const navigate = useNavigate();
  if (to) {
    return (
      <Link to={to} aria-label="Back" className={cls}>
        {icon}
      </Link>
    );
  }
  return (
    <button type="button" onClick={() => navigate(-1)} aria-label="Back" className={cls}>
      {icon}
    </button>
  );
}
