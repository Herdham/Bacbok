import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import Screen from "../components/Screen.jsx";
import Logo from "../components/Logo.jsx";
import { getMe } from "../lib/api.js";
import { getToken } from "../lib/session.js";

// Screen 1. While the brand shows (~2s), we also check if the user is already logged in.
export default function Splash() {
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    const minimumShow = new Promise((resolve) => setTimeout(resolve, 2200));
    // Has a saved token? Ask the server if it is still valid. Otherwise: nobody.
    const who = getToken() ? getMe().catch(() => null) : Promise.resolve(null);

    Promise.all([minimumShow, who]).then(([, me]) => {
      if (cancelled) return;
      if (me) navigate(me.display_name ? "/chats" : "/profile-setup", { replace: true });
      else navigate("/welcome", { replace: true });
    });

    return () => {
      cancelled = true;
    };
  }, [navigate]);

  return (
    <Screen glow className="items-center justify-center text-center">
      <Logo size={150} showWord />
      <p className="mt-3 text-sm text-usmo-muted">
        More than just messages.
        <br />
        Chat. Connect. Share. Explore.
      </p>
      <div className="absolute bottom-10 flex gap-2">
        <span className="h-1.5 w-6 animate-pulse rounded-full bg-usmo-red" />
        <span className="h-1.5 w-1.5 rounded-full bg-usmo-line" />
        <span className="h-1.5 w-1.5 rounded-full bg-usmo-line" />
      </div>
    </Screen>
  );
}
