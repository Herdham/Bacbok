import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Screen from "../components/Screen.jsx";
import BackButton from "../components/BackButton.jsx";
import Input from "../components/Input.jsx";
import Button from "../components/Button.jsx";
import PhoneInput from "../components/PhoneInput.jsx";
import PersonRow from "../components/PersonRow.jsx";
import SettingsRow from "../components/SettingsRow.jsx";
import { getMe, searchPeople } from "../lib/api.js";
import { usePersonActions } from "../lib/usePersonActions.js";

// "Find people". Two ways to search:
//   1. Username: works for everybody, across both networks.
//   2. Your own network's identifier: phone number (phone accounts) or email (email accounts).
export default function People() {
  const navigate = useNavigate();
  const [me, setMe] = useState(null);
  const [tab, setTab] = useState("username");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [results, setResults] = useState(null); // null = nothing searched yet
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  function fail(err) {
    if (err.status === 401) navigate("/welcome", { replace: true });
    else setError(err.message);
  }

  useEffect(() => {
    getMe().then(setMe).catch(fail);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const { busyId, request, accept } = usePersonActions(setResults, fail);

  const isPhone = me?.kind === "phone";
  const canSearch =
    tab === "username" ? username.trim().length >= 3 : isPhone ? phone.length >= 9 : email.includes("@");

  async function submit(e) {
    e.preventDefault();
    if (!canSearch || loading) return;
    setError("");
    setLoading(true);
    try {
      const params =
        tab === "username" ? { username: username.trim() } : isPhone ? { phone } : { email: email.trim() };
      setResults(await searchPeople(params));
    } catch (err) {
      setResults(null);
      fail(err);
    } finally {
      setLoading(false);
    }
  }

  const tabClass = (active) =>
    `flex-1 rounded-usmo py-2 text-sm ${active ? "bg-usmo-red text-white" : "text-usmo-muted"}`;

  return (
    <Screen className="pb-10">
      <BackButton to="/explore" />
      <h1 className="mt-6 text-2xl font-bold">Find people</h1>

      <div className="mt-6 space-y-3">
        <SettingsRow label="Requests & connections" to="/people/requests" />
        {isPhone && <SettingsRow label="Your contacts on Bacbok" to="/people/contacts" />}
      </div>

      <form onSubmit={submit} className="mt-8">
        <div className="flex gap-1 rounded-usmo border border-usmo-line bg-usmo-surface p-1">
          <button type="button" onClick={() => setTab("username")} className={tabClass(tab === "username")}>
            Username
          </button>
          <button type="button" onClick={() => setTab("native")} className={tabClass(tab === "native")}>
            {isPhone ? "Phone number" : "Email"}
          </button>
        </div>

        <div className="mt-4">
          {tab === "username" ? (
            <Input
              label="Exact username"
              placeholder="@jane_doe"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoCapitalize="none"
              autoCorrect="off"
            />
          ) : isPhone ? (
            <PhoneInput onChange={setPhone} />
          ) : (
            <Input
              label="Exact email address"
              type="email"
              placeholder="jane@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
        </div>

        <div className="mt-4">
          <Button type="submit" disabled={!canSearch || loading}>
            {loading ? "Searching..." : "Search"}
          </Button>
        </div>
      </form>

      {error && <p className="mt-4 text-sm text-usmo-error">{error}</p>}

      {results && (
        <div className="mt-6 space-y-3">
          {results.length === 0 ? (
            <p className="text-center text-sm text-usmo-muted">
              No one found. Check the spelling. They may also have chosen not to be discoverable.
            </p>
          ) : (
            results.map((p) => (
              <PersonRow key={p.id} person={p} busy={busyId === p.id} onRequest={request} onAccept={accept} />
            ))
          )}
        </div>
      )}
    </Screen>
  );
}
