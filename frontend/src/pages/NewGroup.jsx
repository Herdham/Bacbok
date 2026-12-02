import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Screen from "../components/Screen.jsx";
import BackButton from "../components/BackButton.jsx";
import Input from "../components/Input.jsx";
import Button from "../components/Button.jsx";
import PeoplePicker from "../components/PeoplePicker.jsx";
import { createGroup, getGroupCandidates } from "../lib/api.js";

// Create a group: give it a name and tick the people to add.
export default function NewGroup() {
  const navigate = useNavigate();
  const [people, setPeople] = useState(null);
  const [name, setName] = useState("");
  const [selected, setSelected] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function fail(err) {
    if (err.status === 401) navigate("/welcome", { replace: true });
    else setError(err.message);
  }

  useEffect(() => {
    getGroupCandidates().then(setPeople).catch(fail);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  async function create() {
    setError("");
    setSaving(true);
    try {
      const res = await createGroup(name, selected);
      navigate(`/chat/${res.conversation_id}`, { replace: true });
    } catch (err) {
      fail(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen className="pb-4">
      <BackButton to="/chats" />
      <h1 className="mt-6 text-2xl font-bold">New group</h1>

      <div className="mt-6">
        <Input label="Group name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Weekend plans" />
      </div>

      <p className="mb-3 mt-6 text-sm font-semibold">
        Add people <span className="font-normal text-usmo-muted">({selected.length} selected)</span>
      </p>

      {!people && !error && <p className="text-sm text-usmo-muted">Loading...</p>}
      {people && people.length === 0 && (
        <p className="text-sm text-usmo-muted">
          You have no one to add yet. <Link to="/people" className="text-usmo-accent">Find people</Link> and connect first.
        </p>
      )}
      {people && people.length > 0 && <PeoplePicker people={people} selected={selected} onToggle={toggle} />}

      {error && <p className="mt-3 text-sm text-usmo-error">{error}</p>}

      <div className="sticky bottom-0 mt-4 bg-usmo-bg py-3">
        <Button onClick={create} disabled={saving || !name.trim() || selected.length === 0}>
          {saving ? "Creating..." : "Create group"}
        </Button>
      </div>
    </Screen>
  );
}
