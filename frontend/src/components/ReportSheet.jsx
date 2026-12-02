import { useState } from "react";
import Button from "./Button.jsx";
import { reportUser } from "../lib/api.js";

const REASONS = [
  ["spam", "Spam or scam"],
  ["harassment", "Harassment or bullying"],
  ["fake_account", "Fake account"],
  ["inappropriate", "Inappropriate content"],
  ["other", "Something else"],
];

// A bottom sheet for reporting a person, or one specific message they wrote.
export default function ReportSheet({ userId, userName, messageId, onClose }) {
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function submit() {
    setBusy(true);
    setError("");
    try {
      await reportUser(userId, reason, details.trim() || undefined, messageId);
      setSent(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60" onClick={onClose}>
      <div
        className="max-h-[85dvh] w-full max-w-sm overflow-y-auto rounded-t-2xl bg-usmo-bg p-5"
        style={{ paddingBottom: "calc(1.25rem + env(safe-area-inset-bottom, 0px))" }}
        onClick={(e) => e.stopPropagation()}
      >
        {sent ? (
          <div className="text-center">
            <p className="text-lg font-semibold">Thanks for telling us</p>
            <p className="mt-2 text-sm text-usmo-muted">We will review your report. They won't be told it was you.</p>
            <div className="mt-6">
              <Button onClick={onClose}>Done</Button>
            </div>
          </div>
        ) : (
          <>
            <p className="text-lg font-semibold">Report {userName}</p>
            <p className="mt-1 text-sm text-usmo-muted">What is the problem?</p>

            <div className="mt-4 space-y-2">
              {REASONS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setReason(value)}
                  className={`flex w-full items-center gap-3 rounded-usmo border px-4 py-3 text-left text-sm ${
                    reason === value ? "border-usmo-red bg-usmo-raised" : "border-usmo-line bg-usmo-surface"
                  }`}
                >
                  <span className={`flex h-5 w-5 items-center justify-center rounded-full border ${reason === value ? "border-usmo-red" : "border-usmo-line"}`}>
                    {reason === value && <span className="h-2.5 w-2.5 rounded-full bg-usmo-red" />}
                  </span>
                  {label}
                </button>
              ))}
            </div>

            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value.slice(0, 500))}
              rows={3}
              placeholder="Anything else we should know? (optional)"
              className="mt-4 w-full resize-none rounded-usmo border border-usmo-line bg-usmo-field px-4 py-3 text-sm outline-none placeholder:text-usmo-muted focus:border-usmo-red"
            />
            {error && <p className="mt-2 text-sm text-usmo-error">{error}</p>}

            <div className="mt-4 space-y-2">
              <Button onClick={submit} disabled={!reason || busy}>
                {busy ? "Sending..." : "Send report"}
              </Button>
              <Button variant="secondary" onClick={onClose}>
                Cancel
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
