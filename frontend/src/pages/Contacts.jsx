import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Screen from "../components/Screen.jsx";
import BackButton from "../components/BackButton.jsx";
import Button from "../components/Button.jsx";
import PersonRow from "../components/PersonRow.jsx";
import { ApiError, getContacts, getMe, syncContacts } from "../lib/api.js";
import { splitInternational } from "../lib/countries.js";
import { contactPickerSupported, normalizeContact, pickContacts } from "../lib/contacts.js";
import { usePersonActions } from "../lib/usePersonActions.js";

// The phone network: find which of the people saved in your phone are on Bacbok.
export default function Contacts() {
  const navigate = useNavigate();
  const [me, setMe] = useState(null);
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [syncing, setSyncing] = useState(false);

  function fail(err) {
    if (err.status === 401) navigate("/welcome", { replace: true });
    else setError(err.message);
  }

  useEffect(() => {
    Promise.all([getMe(), getContacts()])
      .then(([m, c]) => {
        setMe(m);
        setList(c);
      })
      .catch(fail);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const { busyId, request, accept } = usePersonActions(setList, fail);

  async function sync() {
    setError("");
    setNote("");
    // Our own country code tells us how to read local numbers like 0906...
    const dial = splitInternational(me.phone.replace(/\D/g, ""))?.country.dial;
    if (!dial) {
      setError("Couldn't work out your country code.");
      return;
    }
    setSyncing(true);
    try {
      const raw = await pickContacts(); // the phone's own contact chooser opens here
      const numbers = [...new Set(raw.map((n) => normalizeContact(n, dial)))];
      let latest = list;
      for (let i = 0; i < numbers.length; i += 1000) {
        latest = (await syncContacts(numbers.slice(i, i + 1000))).contacts;
      }
      setList(latest);
      setNote(`Checked ${numbers.length} numbers: ${latest.length} of your contacts are on Bacbok.`);
    } catch (err) {
      if (err instanceof ApiError) fail(err);
      else if (err.name !== "AbortError") setError("Couldn't read your contacts.");
    } finally {
      setSyncing(false);
    }
  }

  const notPhone = me && me.kind !== "phone";

  return (
    <Screen className="pb-10">
      <BackButton to="/people" />
      <h1 className="mt-6 text-2xl font-bold">Your contacts</h1>
      <p className="mt-1 text-sm text-usmo-muted">People from your phone who are on Bacbok</p>

      {notPhone && (
        <p className="mt-6 text-sm text-usmo-muted">
          Contact sync is for phone accounts. Email accounts find people by username or exact email.
        </p>
      )}

      {me && !notPhone && (
        <div className="mt-6">
          {contactPickerSupported() ? (
            <Button onClick={sync} disabled={syncing}>
              {syncing ? "Checking..." : "Sync contacts"}
            </Button>
          ) : (
            <p className="text-sm text-usmo-muted">
              This browser can't open your contacts. Use Find people, then the Phone number tab.
            </p>
          )}
          <p className="mt-3 text-xs text-usmo-muted">
            Only the contacts you choose are sent. We don't keep your address book, only a record of
            which of them are on Bacbok.
          </p>
        </div>
      )}

      {note && <p className="mt-4 text-sm text-usmo-accent">{note}</p>}
      {error && <p className="mt-4 text-sm text-usmo-error">{error}</p>}
      {!list && !error && <p className="mt-6 text-sm text-usmo-muted">Loading...</p>}

      <div className="mt-6 space-y-3">
        {list?.map((p) => (
          <PersonRow key={p.id} person={p} busy={busyId === p.id} onRequest={request} onAccept={accept} />
        ))}
        {list?.length === 0 && !notPhone && (
          <p className="text-center text-sm text-usmo-muted">No contacts found yet. Tap Sync contacts.</p>
        )}
      </div>
    </Screen>
  );
}
