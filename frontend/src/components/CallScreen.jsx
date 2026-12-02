import { useEffect, useRef, useState } from "react";
import Avatar from "./Avatar.jsx";
import { useCall } from "../lib/call.jsx";
import { formatDuration } from "../lib/time.js";

const Icon = ({ children }) => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
);
const PHONE =
  "M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z";

function Btn({ onClick, label, tone = "dark", off = false, children }) {
  const tones = {
    dark: off ? "bg-white text-black" : "bg-white/15 text-white",
    red: "bg-red-600 text-white",
    green: "bg-usmo-success text-white",
  };
  return (
    <div className="flex flex-col items-center gap-2">
      <button type="button" onClick={onClick} aria-label={label} className={`flex h-16 w-16 items-center justify-center rounded-full ${tones[tone]}`}>
        {children}
      </button>
      <span className="text-xs text-white/80">{label}</span>
    </div>
  );
}

// The full-screen call: ringing, calling, in progress, with mute / camera / end buttons.
export default function CallScreen() {
  const { call, localStream, remoteStream, accept, decline, hangup, toggleMute, toggleCamera } = useCall();
  const remoteRef = useRef(null);
  const localRef = useRef(null);
  const [secs, setSecs] = useState(0);

  // Plug the streams into the <video> elements.
  useEffect(() => {
    if (remoteRef.current) remoteRef.current.srcObject = remoteStream;
  }, [remoteStream, call.status]);
  useEffect(() => {
    if (localRef.current) localRef.current.srcObject = localStream;
  }, [localStream, call.status]);

  // The call timer.
  useEffect(() => {
    if (call.status !== "active") {
      setSecs(0);
      return undefined;
    }
    const t = setInterval(() => setSecs(Math.floor((Date.now() - call.startedAt) / 1000)), 500);
    return () => clearInterval(t);
  }, [call.status, call.startedAt]);

  if (call.status === "idle") return null;

  const incoming = call.status === "incoming";
  const showVideo = call.video && (call.status === "connecting" || call.status === "active");
  const statusText = {
    calling: "Calling...",
    ringing: "Ringing...",
    connecting: "Connecting...",
    active: formatDuration(secs * 1000),
    incoming: `Incoming ${call.video ? "video" : "voice"} call`,
    ended: call.note,
  }[call.status];

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-[#0D0306] text-white">
      {/* The other person's video. It stays on screen (hidden) for voice calls so their sound plays. */}
      <video
        ref={remoteRef}
        autoPlay
        playsInline
        className={showVideo ? "absolute inset-0 h-full w-full object-cover" : "pointer-events-none absolute h-px w-px opacity-0"}
      />
      {showVideo && localStream && (
        <video
          ref={localRef}
          autoPlay
          playsInline
          muted
          className="absolute right-4 top-14 z-10 h-40 w-28 -scale-x-100 rounded-xl border border-white/20 object-cover"
        />
      )}

      <div className="relative z-10 flex flex-1 flex-col items-center px-6 pt-24 text-center">
        {!(showVideo && call.status === "active") && (
          <Avatar name={call.peer?.display_name} src={call.peer?.avatar_url} size={120} />
        )}
        <h2 className="mt-5 text-2xl font-semibold drop-shadow">{call.peer?.display_name}</h2>
        <p className="mt-1 text-sm text-white/75 drop-shadow">{statusText}</p>
      </div>

      <div
        className="relative z-10 flex items-end justify-center gap-7 pb-10"
        style={{ paddingBottom: "calc(2.5rem + env(safe-area-inset-bottom, 0px))" }}
      >
        {incoming && (
          <>
            <Btn tone="red" label="Decline" onClick={decline}>
              <Icon>
                <g transform="rotate(135 12 12)">
                  <path d={PHONE} />
                </g>
              </Icon>
            </Btn>
            <Btn tone="green" label="Accept" onClick={accept}>
              <Icon>
                <path d={PHONE} />
              </Icon>
            </Btn>
          </>
        )}
        {!incoming && call.status !== "ended" && (
          <>
            <Btn label={call.muted ? "Unmute" : "Mute"} off={call.muted} onClick={toggleMute}>
              <Icon>
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3" />
                {call.muted && <path d="M3 3l18 18" />}
              </Icon>
            </Btn>
            {call.video && (
              <Btn label={call.cameraOff ? "Camera on" : "Camera off"} off={call.cameraOff} onClick={toggleCamera}>
                <Icon>
                  <path d="M23 7l-7 5 7 5V7z" />
                  <rect x="1" y="5" width="15" height="14" rx="2" />
                  {call.cameraOff && <path d="M3 3l18 18" />}
                </Icon>
              </Btn>
            )}
            <Btn tone="red" label="End" onClick={hangup}>
              <Icon>
                <g transform="rotate(135 12 12)">
                  <path d={PHONE} />
                </g>
              </Icon>
            </Btn>
          </>
        )}
      </div>
    </div>
  );
}
