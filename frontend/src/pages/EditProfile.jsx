import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Screen from "../components/Screen.jsx";
import BackButton from "../components/BackButton.jsx";
import Input from "../components/Input.jsx";
import Button from "../components/Button.jsx";
import PhotoPicker from "../components/PhotoPicker.jsx";
import { getMe, saveProfile } from "../lib/api.js";

const MAX_BIO = 160;

// Edit your photo, name, username and bio. The photo saves the moment you pick it;
// the text fields save when you tap Save.
export default function EditProfile() {
  const navigate = useNavigate();
  const [me, setMe] = useState(null);
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getMe()
      .then((m) => {
        setMe(m);
        setName(m.display_name || "");
        setUsername(m.username || "");
        setBio(m.bio || "");
      })
      .catch(() => navigate("/welcome", { replace: true }));
  }, [navigate]);

  async function save(e) {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      await saveProfile(name, username, bio);
      navigate("/profile", { replace: true });
    } catch (err) {
      if (err.status === 401) navigate("/welcome", { replace: true });
      else setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (!me) {
    return (
      <Screen className="items-center justify-center">
        <p className="text-sm text-usmo-muted">Loading...</p>
      </Screen>
    );
  }

  const usernameRequired = me.kind === "email";

  return (
    <Screen className="pb-10">
      <BackButton to="/profile" />
      <h1 className="mt-6 text-2xl font-bold">Edit profile</h1>

      <div className="mt-6">
        <PhotoPicker
          name={name}
          url={me.avatar_url}
          onChange={(url) => setMe((m) => ({ ...m, avatar_url: url }))}
          onError={(err) => setError(err.message)}
        />
      </div>

      <form onSubmit={save} className="mt-8 space-y-4">
        <Input label="Display name" value={name} onChange={(e) => setName(e.target.value)} maxLength={50} />
        <Input
          label={usernameRequired ? "Username" : "Username (optional)"}
          placeholder="@jane_doe"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          maxLength={21}
          autoCapitalize="none"
          autoCorrect="off"
        />

        <label className="block text-left">
          <span className="mb-1 flex justify-between text-xs text-usmo-muted">
            <span>Bio (optional)</span>
            <span>
              {bio.length}/{MAX_BIO}
            </span>
          </span>
          <textarea
            value={bio}
            onChange={(e) => setBio(e.target.value.slice(0, MAX_BIO))}
            rows={3}
            placeholder="Tell people a little about you"
            className="w-full resize-none rounded-usmo border border-usmo-line bg-usmo-field px-4 py-3 text-sm outline-none placeholder:text-usmo-muted focus:border-usmo-red"
          />
        </label>

        {error && <p className="text-sm text-usmo-error">{error}</p>}

        <Button type="submit" disabled={saving || !name.trim() || (usernameRequired && !username.trim())}>
          {saving ? "Saving..." : "Save"}
        </Button>
      </form>
    </Screen>
  );
}
