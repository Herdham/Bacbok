import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Screen from "../components/Screen.jsx";
import BackButton from "../components/BackButton.jsx";
import SettingsRow from "../components/SettingsRow.jsx";
import { getPrivacy, updatePrivacy } from "../lib/api.js";

// The three questions and their allowed answers (the server accepts only these values).
const GROUPS = [
  {
    key: "find_me",
    title: "Who can find me?",
    options: [
      { value: "everyone", label: "Everyone", hint: "Anyone with your number, email or username can find you." },
      { value: "nobody", label: "Nobody", hint: "You won't appear in search or contact matching." },
    ],
  },
  {
    key: "message_me",
    title: "Who can message me?",
    options: [
      { value: "everyone", label: "Everyone who can find me", hint: "They can start a chat straight away." },
      { value: "connections", label: "My connections only", hint: "Everyone else must send a request first." },
    ],
  },
  {
    key: "show_presence",
    title: "Who can see when I'm online?",
    options: [
      { value: "everyone", label: "Everyone", hint: "People you chat with see your green dot and last seen." },
      { value: "nobody", label: "Nobody", hint: "Your online status and last seen are hidden." },
    ],
  },
  {
    key: "see_posts",
    title: "Who can see my posts?",
    options: [
      { value: "everyone", label: "Everyone", hint: "Your posts are public." },
      { value: "connections", label: "Only my connections", hint: "People you chat with." },
      { value: "nobody", label: "Only me", hint: "Your posts are private." },
    ],
  },
];

export default function PrivacySettings() {
  const navigate = useNavigate();
  const [privacy, setPrivacy] = useState(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  function fail(err) {
    if (err.status === 401) navigate("/welcome", { replace: true });
    else setError(err.message);
  }

  useEffect(() => {
    getPrivacy().then(setPrivacy).catch(fail);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Saves instantly when you tap an option. If the server says no, we undo the change.
  async function choose(key, value) {
    const previous = privacy;
    const next = { ...privacy, [key]: value };
    setPrivacy(next);
    setError("");
    try {
      await updatePrivacy(next);
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    } catch (err) {
      setPrivacy(previous);
      fail(err);
    }
  }

  return (
    <Screen>
      <BackButton to="/settings" />
      <div className="mt-6 flex items-baseline justify-between">
        <h1 className="text-2xl font-bold">Privacy & Security</h1>
        {saved && <span className="text-xs text-usmo-accent">Saved</span>}
      </div>

      {error && <p className="mt-3 text-sm text-usmo-error">{error}</p>}
      {!privacy && !error && <p className="mt-6 text-sm text-usmo-muted">Loading...</p>}

      {privacy &&
        GROUPS.map((g) => (
          <section key={g.key} className="mt-8">
            <h2 className="mb-3 text-sm font-semibold">{g.title}</h2>
            <div className="space-y-2">
              {g.options.map((o) => {
                const active = privacy[g.key] === o.value;
                return (
                  <button
                    key={o.value}
                    type="button"
                    onClick={() => choose(g.key, o.value)}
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
          </section>
        ))}

      <div className="mt-10">
        <SettingsRow label="Blocked contacts" hint="People you blocked" to="/settings/blocked" />
      </div>
    </Screen>
  );
}
