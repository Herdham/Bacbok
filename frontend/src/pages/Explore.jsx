import Screen from "../components/Screen.jsx";
import SettingsRow from "../components/SettingsRow.jsx";

// The Explore tab (template screen 10). Only "Discover People" works so far.
export default function Explore() {
  return (
    <Screen className="pb-28">
      <h1 className="text-2xl font-bold">Explore</h1>
      <div className="mt-6 space-y-3">
        <SettingsRow label="Discover People" hint="Find people you may know" to="/people" />
        <SettingsRow label="Public Posts" hint="Explore content from around the world" soon />
        <SettingsRow label="Videos" hint="Watch trending videos" soon />
        <SettingsRow label="Groups" hint="Find or join groups" soon />
        <SettingsRow label="More Features" hint="Tools, services and more" soon />
      </div>
    </Screen>
  );
}
