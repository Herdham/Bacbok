import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Screen from "../components/Screen.jsx";
import BackButton from "../components/BackButton.jsx";
import Button from "../components/Button.jsx";
import PeoplePicker from "../components/PeoplePicker.jsx";
import { addGroupMembers, getGroup, getGroupCandidates } from "../lib/api.js";

// Add more people to an existing group (admins only; the server checks).
export default function AddMembers() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [people, setPeople] = useState(null);
  const [limit, setLimit] = useState(49);
  const [selected, setSelected] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function fail(err) {
    if (err.status === 401) navigate("/welcome", { replace: true });
    else setError(err.message);
  }

  useEffect(() => {
    // Show only people who are not in the group yet.
    Promise.all([getGroup(id), getGroupCandidates()])
      .then(([group, candidates]) => {
        const inGroup = new Set(group.members.map((m) => m.id));
        setPeople(candidates.filter((p) => !inGroup.has(p.id)));
        setLimit(50 - group.members.length);
      })
      .catch(fail);
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (uid) => setSelected((s) => (s.includes(uid) ? s.filter((x) => x !== uid) : [...s, uid]));

  async function add() {
    setError("");
    setSaving(true);
    try {
      await addGroupMembers(id, selected);
      navigate(`/chat/${id}/info`, { replace: true });
    } catch (err) {
      fail(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen className="pb-4">
      <BackButton to={`/chat/${id}/info`} />
      <h1 className="mt-6 text-2xl font-bold">Add people</h1>
      <p className="mb-4 mt-1 text-sm text-usmo-muted">{selected.length} selected</p>

      {!people && !error && <p className="text-sm text-usmo-muted">Loading...</p>}
      {people && people.length === 0 && <p className="text-sm text-usmo-muted">Everyone you know is already in this group.</p>}
      {people && people.length > 0 && <PeoplePicker people={people} selected={selected} onToggle={toggle} max={limit} />}

      {error && <p className="mt-3 text-sm text-usmo-error">{error}</p>}

      <div className="sticky bottom-0 mt-4 bg-usmo-bg py-3">
        <Button onClick={add} disabled={saving || selected.length === 0}>
          {saving ? "Adding..." : "Add to group"}
        </Button>
      </div>
    </Screen>
  );
}
