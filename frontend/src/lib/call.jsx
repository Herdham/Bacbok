import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { getIceServers } from "./api.js";
import { useChat } from "./chat.jsx";
import { startRing, stopRing } from "./ringtone.js";

// The brain of voice and video calling. It uses WebRTC: the two phones connect DIRECTLY
// (or through a relay) and the sound/video flows between them. Our server only passes the
// small "setup" messages over the live connection (see calls.rs).
//
// status:  idle -> calling -> ringing -> connecting -> active -> ended -> idle      (I call)
//          idle -> incoming -> connecting -> active -> ended -> idle              (I am called)
const IDLE = { status: "idle" };

const REASONS = {
  declined: "Call declined",
  no_answer: "No answer",
  unavailable: "Not available right now",
  busy: "Busy on another call",
  cancelled: "Missed call",
  ended: "Call ended",
  disconnected: "Connection lost",
  not_allowed: "You can't call this person",
  too_many: "Too many calls. Try again later",
};

const CallContext = createContext({
  call: IDLE,
  localStream: null,
  remoteStream: null,
  startCall: async () => {},
  accept: async () => {},
  decline: () => {},
  hangup: () => {},
  toggleMute: () => {},
  toggleCamera: () => {},
});
export const useCall = () => useContext(CallContext);

const getMedia = (video) =>
  navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true },
    video: video ? { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" } : false,
  });

export function CallProvider({ children }) {
  const { subscribe, sendSignal } = useChat();
  const [call, setCall] = useState(IDLE);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);

  const callRef = useRef(IDLE);     // always the latest call state, for event handlers
  const pcRef = useRef(null);       // the WebRTC connection
  const localRef = useRef(null);    // my microphone / camera
  const offerRef = useRef(null);    // the caller's offer, kept while the phone rings
  const pendingIce = useRef([]);    // network candidates that arrive before we are ready

  const update = useCallback((patch) => {
    callRef.current = { ...callRef.current, ...patch };
    setCall(callRef.current);
  }, []);

  // Switch off the camera and microphone and close the connection.
  const stopMedia = useCallback(() => {
    localRef.current?.getTracks().forEach((t) => t.stop());
    localRef.current = null;
    pcRef.current?.close();
    pcRef.current = null;
    pendingIce.current = [];
    setLocalStream(null);
    setRemoteStream(null);
  }, []);

  // Show a short message ("Call ended", "No answer"...) and then go back to normal.
  const finish = useCallback(
    (note) => {
      stopRing();
      stopMedia();
      if (!note) {
        callRef.current = IDLE;
        setCall(IDLE);
        return;
      }
      update({ status: "ended", note });
      setTimeout(() => {
        if (callRef.current.status === "ended") {
          callRef.current = IDLE;
          setCall(IDLE);
        }
      }, 1800);
    },
    [stopMedia, update]
  );

  // Builds the connection and wires its events.
  const createPeer = useCallback(
    async (callId) => {
      const ice = await getIceServers().catch(() => ({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] }));
      const pc = new RTCPeerConnection({ iceServers: ice.iceServers });
      pc.onicecandidate = (e) => {
        if (e.candidate) sendSignal({ type: "call_ice", call_id: callId, candidate: e.candidate });
      };
      pc.ontrack = (e) => setRemoteStream(e.streams[0] ?? new MediaStream([e.track]));
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "connected") {
          update({ status: "active", startedAt: callRef.current.startedAt || Date.now() });
        } else if (pc.connectionState === "failed") {
          sendSignal({ type: "call_end", call_id: callId });
          finish("Connection lost");
        }
      };
      pcRef.current = pc;
      return pc;
    },
    [finish, sendSignal, update]
  );

  const flushIce = useCallback(async () => {
    const pc = pcRef.current;
    for (const cand of pendingIce.current) await pc.addIceCandidate(cand).catch(() => {});
    pendingIce.current = [];
  }, []);

  // ----- I make a call -----
  const startCall = useCallback(
    async (peer, video) => {
      if (callRef.current.status !== "idle") return;
      const callId = crypto.randomUUID();
      update({ status: "calling", callId, peer, video, muted: false, cameraOff: false, note: "", startedAt: null });
      try {
        const stream = await getMedia(video);
        localRef.current = stream;
        setLocalStream(stream);
        const pc = await createPeer(callId);
        stream.getTracks().forEach((t) => pc.addTrack(t, stream));
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        const sent = sendSignal({ type: "call_invite", call_id: callId, to: peer.id, video, sdp: offer.sdp });
        if (!sent) throw new Error("offline");
      } catch (err) {
        finish(
          err.name === "NotAllowedError" || err.name === "NotFoundError"
            ? "Allow microphone and camera access to call"
            : "Couldn't start the call"
        );
      }
    },
    [createPeer, finish, sendSignal, update]
  );

  // ----- I answer -----
  const accept = useCallback(async () => {
    const c = callRef.current;
    if (c.status !== "incoming") return;
    stopRing();
    update({ status: "connecting" });
    try {
      const stream = await getMedia(c.video);
      localRef.current = stream;
      setLocalStream(stream);
      const pc = await createPeer(c.callId);
      stream.getTracks().forEach((t) => pc.addTrack(t, stream));
      await pc.setRemoteDescription({ type: "offer", sdp: offerRef.current });
      await flushIce();
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      sendSignal({ type: "call_accept", call_id: c.callId, sdp: answer.sdp });
    } catch (err) {
      sendSignal({ type: "call_decline", call_id: c.callId });
      finish(
        err.name === "NotAllowedError" || err.name === "NotFoundError"
          ? "Allow microphone and camera access to answer"
          : "Couldn't connect the call"
      );
    }
  }, [createPeer, finish, flushIce, sendSignal, update]);

  const decline = useCallback(() => {
    const c = callRef.current;
    if (c.callId) sendSignal({ type: "call_decline", call_id: c.callId });
    finish("");
  }, [finish, sendSignal]);

  const hangup = useCallback(() => {
    const c = callRef.current;
    if (c.callId) sendSignal({ type: "call_end", call_id: c.callId });
    finish(c.status === "active" ? "Call ended" : "Call cancelled");
  }, [finish, sendSignal]);

  const toggleMute = useCallback(() => {
    localRef.current?.getAudioTracks().forEach((t) => (t.enabled = !t.enabled));
    update({ muted: !callRef.current.muted });
  }, [update]);

  const toggleCamera = useCallback(() => {
    localRef.current?.getVideoTracks().forEach((t) => (t.enabled = !t.enabled));
    update({ cameraOff: !callRef.current.cameraOff });
  }, [update]);

  // ----- messages from the server -----
  useEffect(
    () =>
      subscribe(async (ev) => {
        const c = callRef.current;
        switch (ev.type) {
          case "call_incoming":
            if (c.status !== "idle") {
              sendSignal({ type: "call_decline", call_id: ev.call_id }); // I am busy
              return;
            }
            offerRef.current = ev.sdp;
            pendingIce.current = [];
            update({ status: "incoming", callId: ev.call_id, peer: ev.from, video: ev.video, muted: false, cameraOff: false, note: "", startedAt: null });
            startRing();
            break;
          case "call_ringing":
            if (c.callId === ev.call_id && c.status === "calling") update({ status: "ringing" });
            break;
          case "call_accepted":
            if (c.callId === ev.call_id && pcRef.current) {
              update({ status: "connecting" });
              await pcRef.current.setRemoteDescription({ type: "answer", sdp: ev.sdp }).catch(() => {});
              await flushIce();
            }
            break;
          case "call_ice":
            if (c.callId !== ev.call_id) break;
            if (pcRef.current?.remoteDescription) await pcRef.current.addIceCandidate(ev.candidate).catch(() => {});
            else pendingIce.current.push(ev.candidate);
            break;
          case "call_ended":
            if (c.callId === ev.call_id) finish(REASONS[ev.reason] || "Call ended");
            break;
          case "call_taken": // answered or declined on another of my devices
            if (c.callId === ev.call_id && c.status === "incoming") finish("");
            break;
          case "ready": // the connection to the server was re-made: any call on it is gone
            if (c.status !== "idle" && c.status !== "ended") finish("Connection lost");
            break;
          default:
        }
      }),
    [subscribe, sendSignal, update, finish, flushIce]
  );

  useEffect(() => () => stopMedia(), [stopMedia]);

  return (
    <CallContext.Provider
      value={{ call, localStream, remoteStream, startCall, accept, decline, hangup, toggleMute, toggleCamera }}
    >
      {children}
    </CallContext.Provider>
  );
}
