import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Screen from "../components/Screen.jsx";
import SettingsRow from "../components/SettingsRow.jsx";
import Avatar from "../components/Avatar.jsx";
import { getMe, logout } from "../lib/api.js";
import { clearSession } from "../lib/session.js";

// The Settings tab. Privacy, Devices and Log out work now; the rest arrive later.
export default function Settings() {
  const navigate = useNavigate();
  const [me, setMe] = useState(null);

  useEffect(() => {
    getMe()
      .then(setMe)
      .catch(() => navigate("/welcome", { replace: true }));
  }, [navigate]);

  async function handleLogout() {
    if (!window.confirm("Log out of Bacbok on this device?")) return;
    try {
      await logout(); // tell the server to delete this device's session
    } catch {
      /* even if the server can't be reached, still log out locally */
    }
    clearSession();
    navigate("/welcome", { replace: true });
  }

  return (
    <Screen className="pb-28">
      <h1 className="text-2xl font-bold">Settings</h1>

      {me && (
        <Link
          to="/profile"
          className="mt-6 flex items-center gap-4 rounded-usmo border border-usmo-line bg-usmo-surface p-4 hover:bg-usmo-raised"
        >
          <Avatar name={me.display_name} src={me.avatar_url} size={48} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{me.display_name}</p>
            <p className="truncate text-xs text-usmo-muted">
              {me.username ? `@${me.username}` : me.phone || me.email}
            </p>
          </div>
          <span className="text-xs text-usmo-muted">View profile</span>
        </Link>
      )}

      <div className="mt-6 space-y-3">
        <SettingsRow label="Privacy & Security" hint="Who can find, message and see you" to="/settings/privacy" />
        <SettingsRow label="Devices" hint="Where you're logged in" to="/settings/devices" />
        <SettingsRow label="Notifications" soon />
        <SettingsRow label="Appearance" hint="Light, dark or match your phone" to="/settings/appearance" />
        <SettingsRow label="Help & Support" soon />
        <SettingsRow label="About Bacbok" soon />
        <SettingsRow label="Log Out" danger onClick={handleLogout} />
      </div>
    </Screen>
  );
}
