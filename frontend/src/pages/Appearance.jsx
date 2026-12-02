import { useState } from "react";
import Screen from "../components/Screen.jsx";
import BackButton from "../components/BackButton.jsx";
import { getThemeChoice, setThemeChoice } from "../lib/theme.js";

const OPTIONS = [
  { value: "dark", label: "Dark", hint: "Deep wine-black. Easy on the eyes at night." },
  { value: "light", label: "Light", hint: "Soft warm white for bright places." },
  { value: "system", label: "System", hint: "Follow your phone's setting." },
];

// Settings > Appearance. The choice is saved on this device and applied instantly.
export default function Appearance() {
  const [choice, setChoice] = useState(getThemeChoice());

  function pick(value) {
    setChoice(value);
    setThemeChoice(value);
  }

  return (
    <Screen>
      <BackButton to="/settings" />
      <h1 className="mt-6 text-2xl font-bold">Appearance</h1>
      <p className="mt-1 text-sm text-usmo-muted">Theme</p>

      <div className="mt-6 space-y-2">
        {OPTIONS.map((o) => {
          const active = choice === o.value;
          return (
            <button
              key={o.value}
              type="button"
              onClick={() => pick(o.value)}
              className={`flex w-full items-start gap-3 rounded-usmo border px-4 py-3 text-left transition ${
                active ? "border-usmo-red bg-usmo-raised" : "border-usmo-line bg-usmo-surface"
              }`}
            >
              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                  active ? "border-usmo-red" : "border-usmo-line"
                }`}
              >
                {active && <span className="h-2.5 w-2.5 rounded-full bg-usmo-red" />}
              </span>
              <span>
                <span className="block text-sm">{o.label}</span>
                <span className="block text-xs text-usmo-muted">{o.hint}</span>
              </span>
            </button>
          );
        })}
      </div>
    </Screen>
  );
}
