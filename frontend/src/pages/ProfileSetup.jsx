import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Screen from "../components/Screen.jsx";
import Input from "../components/Input.jsx";
import Button from "../components/Button.jsx";
import PhotoPicker from "../components/PhotoPicker.jsx";
import { getMe, saveProfile } from "../lib/api.js";

// Screen "Set up your profile". Display name for everyone.
// Username: required for email accounts (it is how they get found),
// optional for phone accounts (they are found through contacts).
export default function ProfileSetup() {
  const navigate = useNavigate();
  const [me, setMe] = useState(null);
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Ask the server who we are. A bad token is cleared by api.js; we go back to start.
  useEffect(() => {
    getMe()
      .then(setMe)
      .catch(() => navigate("/welcome", { replace: true }));
  }, [navigate]);

  async function submit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await saveProfile(name, username);
      navigate("/chats", { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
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
    <Screen>
      <form onSubmit={submit} className="mt-10 flex flex-1 flex-col">
        <h1 className="text-2xl font-bold">Set up your profile</h1>
        <p className="mt-1 text-sm text-usmo-muted">This will be visible to people you chat with.</p>

        <div className="mt-6">
          <PhotoPicker
            name={name}
            url={me.avatar_url}
            onChange={(url) => setMe((m) => ({ ...m, avatar_url: url }))}
            onError={(err) => setError(err.message)}
          />
        </div>

        <div className="mt-8 space-y-4">
          <Input
            label="Display name"
            placeholder="Jane Doe"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={50}
            autoFocus
          />
          <Input
            label={usernameRequired ? "Username" : "Username (optional)"}
            placeholder="@jane_doe"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            maxLength={21}
            autoCapitalize="none"
            autoCorrect="off"
          />
          <p className="text-xs text-usmo-muted">
            {usernameRequired
              ? "Your username is how people find and message you."
              : "Lets people outside your contacts reach you."}
          </p>
        </div>

        {error && <p className="mt-3 text-sm text-usmo-error">{error}</p>}

        <div className="mt-auto pt-8">
          <Button type="submit" disabled={loading || !name.trim() || (usernameRequired && !username.trim())}>
            {loading ? "Saving..." : "Continue"}
          </Button>
        </div>
      </form>
    </Screen>
  );
}
