import { useState } from "react";
import { useNavigate } from "react-router-dom";
import Screen from "../components/Screen.jsx";
import BackButton from "../components/BackButton.jsx";
import Input from "../components/Input.jsx";
import ArrowButton from "../components/ArrowButton.jsx";
import PhoneInput from "../components/PhoneInput.jsx";
import { requestCode } from "../lib/api.js";

const COPY = {
  phone: {
    title: "Your phone number",
    subtitle: "Please confirm your country code and enter your phone number.",
  },
  email: {
    title: "Your email",
    subtitle: "Enter your email and we'll send you a 6-digit code.",
  },
};

// "Register with phone / email" (and the login versions: same flow, same screen).
export default function Entry({ channel, mode }) {
  const navigate = useNavigate();
  const c = COPY[channel];
  // For phone this is the clean "+2349060709509" built by PhoneInput.
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Phone: "+" plus at least 8 digits. Email: must contain an @.
  const canSubmit = channel === "phone" ? value.length >= 9 : value.includes("@");

  async function submit(e) {
    e.preventDefault();
    if (!canSubmit || loading) return;
    setError("");
    setLoading(true);
    try {
      await requestCode(channel, value);
      navigate("/verify", { state: { channel, identifier: value.trim(), mode } });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen>
      <BackButton to={`/${mode}`} />

      <form onSubmit={submit} className="mt-10 flex flex-col">
        <h1 className="text-center text-2xl font-bold">{c.title}</h1>
        <p className="mt-2 text-center text-sm text-usmo-muted">{c.subtitle}</p>

        <div className="mt-8">
          {channel === "phone" ? (
            <PhoneInput onChange={setValue} />
          ) : (
            <Input
              label="Email address"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              autoFocus
            />
          )}
        </div>

        {error && <p className="mt-3 text-sm text-usmo-error">{error}</p>}

        {/* Right under the fields, not pinned to the bottom of the screen. */}
        <div className="mt-6 flex justify-end">
          <ArrowButton loading={loading} disabled={!canSubmit || loading} />
        </div>
      </form>
    </Screen>
  );
}
