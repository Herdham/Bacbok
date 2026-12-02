import { NavLink } from "react-router-dom";
import { useChat } from "../lib/chat.jsx";

const Icon = ({ children }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
);

const TABS = [
  { to: "/chats", label: "Chats", icon: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /> },
  {
    to: "/calls",
    label: "Calls",
    icon: <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />,
  },
  {
    to: "/posts",
    label: "Posts",
    icon: (
      <>
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="M7 8h10M7 12h10M7 16h6" />
      </>
    ),
  },
  {
    to: "/explore",
    label: "Explore",
    icon: (
      <>
        <circle cx="12" cy="12" r="10" />
        <path d="M16 8l-2 6-6 2 2-6z" />
      </>
    ),
  },
  {
    to: "/settings",
    label: "Settings",
    icon: (
      <>
        <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
      </>
    ),
  },
];

// The bottom navigation bar from the template. Stays above the phone's gesture bar.
export default function TabBar() {
  const { unreadTotal } = useChat();
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-usmo-line bg-usmo-bg/95 backdrop-blur"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      <div className="mx-auto flex max-w-sm">
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            className={({ isActive }) =>
              `flex flex-1 flex-col items-center gap-1 py-3 text-[11px] ${
                isActive ? "text-usmo-accent" : "text-usmo-muted"
              }`
            }
          >
            <span className="relative">
              <Icon>{t.icon}</Icon>
              {t.to === "/chats" && unreadTotal > 0 && (
                <span className="absolute -right-2.5 -top-1.5 min-w-[18px] rounded-full bg-usmo-highlight px-1 text-center text-[10px] font-bold leading-[18px] text-white">
                  {unreadTotal > 99 ? "99+" : unreadTotal}
                </span>
              )}
            </span>
            {t.label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
