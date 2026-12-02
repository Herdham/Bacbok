import { useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import Screen from "../components/Screen.jsx";
import BackButton from "../components/BackButton.jsx";
import CodeInput from "../components/CodeInput.jsx";
import Button from "../components/Button.jsx";
import { requestCode, verifyCode } from "../lib/api.js";
import { saveToken } from "../lib/session.js";

// Screen "Verify your number": type the 6-digit code, get logged in.
export default function Verify() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const { channel, identifier, mode } = state || {};

  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [seconds, setSeconds] = useState(60); // resend cooldown, matches the server

  // Countdown for the "Resend code" button.
  useEffect(() => {
    if (seconds <= 0) return;
    const timer = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  // Submit automatically as soon as the 6th digit is typed.
  useEffect(() => {
    if (code.length === 6) submit();
  }, [code]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit() {
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      const res = await verifyCode(channel, identifier, code);
      saveToken(res.token); // this is what keeps the user logged in
      // New (or unfinished) accounts set up their profile; others go to chats.
      const needsProfile = res.is_new_user || !res.user.display_name;
      navigate(needsProfile ? "/profile-setup" : "/chats", { replace: true });
    } catch (err) {
      setError(err.message);
      setCode("");
    } finally {
      setLoading(false);
    }
  }

  async function resend() {
    setError("");
    try {
      await requestCode(channel, identifier);
      setSeconds(60);
    } catch (err) {
      setError(err.message);
    }
  }

  // Opened this page directly (no state)? Start over.
  if (!state) return <Navigate to="/welcome" replace />;

  return (
    <Screen>
      <BackButton to={`/${mode}/${channel}`} />
      <div className="mt-6">
        <h1 className="text-2xl font-bold">Verify your {channel === "phone" ? "number" : "email"}</h1>
        <p className="mt-1 text-sm text-usmo-muted">
          We sent a 6-digit code to <span className="text-usmo-text">{identifier}</span>
        </p>
      </div>

      <div className="mt-8">
        <CodeInput value={code} onChange={setCode} disabled={loading} />
      </div>

      {error && <p className="mt-3 text-sm text-usmo-error">{error}</p>}
      {loading && <p className="mt-3 text-sm text-usmo-muted">Checking...</p>}

      <div className="mt-6 text-center text-sm text-usmo-muted">
        {seconds > 0 ? (
          <>Resend code in 0:{String(seconds).padStart(2, "0")}</>
        ) : (
          <Button variant="ghost" onClick={resend}>
            Resend code
          </Button>
        )}
      </div>
    </Screen>
  );
}
