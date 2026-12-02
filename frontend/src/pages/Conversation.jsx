import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import ChatHeader from "../components/ChatHeader.jsx";
import Composer from "../components/Composer.jsx";
import MessageBubble, { snippet } from "../components/MessageBubble.jsx";
import MessageSheets from "../components/MessageSheets.jsx";
import { getMe, getMessages, markRead, sendMessage, sendVoice, unblockUser } from "../lib/api.js";
import { useCall } from "../lib/call.jsx";
import { useChat } from "../lib/chat.jsx";
import { MAX_MS, useRecorder } from "../lib/useRecorder.js";

const newClientId = () =>
  crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const quoteOf = (m) => ({ id: m.id, sender_id: m.sender_id, kind: m.kind, body: m.kind === "voice" ? "" : m.body.slice(0, 120) });
const toReceipts = (list) => Object.fromEntries(list.map((r) => [r.user_id, { read: r.read, delivered: r.delivered }]));

// One chat, 1:1 or group: bubbles, ticks, replies, voice notes, online status.
export default function Conversation() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { subscribe, sendTyping, refresh, presence, seedPresence } = useChat();
  const rec = useRecorder();
  const { startCall } = useCall();

  const [info, setInfo] = useState(null); // { kind, title, members, other, can_send }
  const [messages, setMessages] = useState([]);
  const [receipts, setReceipts] = useState({}); // other person -> { read, delivered }
  const [hasMore, setHasMore] = useState(false);
  const [typingIds, setTypingIds] = useState([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState(null); // a tapped message (shows Reply / Copy)
  const [replyTo, setReplyTo] = useState(null);   // the message I am replying to
  const [sheet, setSheet] = useState(null);       // "delete" or "report" for the tapped message

  const meRef = useRef(null);
  const messagesRef = useRef([]);
  const listRef = useRef(null);
  const stickRef = useRef(true);   // at the bottom? then follow new messages
  const restoreRef = useRef(null); // keeps scroll position when older messages load
  const readSent = useRef(0);
  const lastTypingSent = useRef(0);
  const typingTimers = useRef({});
  const inputRef = useRef(null);   // the text box (focused after tapping reply)
  const voiceJobs = useRef({});    // client_id -> recording kept so a failed send can be retried

  function fail(err) {
    if (err.status === 401) navigate("/welcome", { replace: true });
    else if (err.status === 404) navigate("/chats", { replace: true });
    else setError(err.message);
  }

  // The ticks use the SLOWEST other person: blue only when everybody has read it.
  const others = Object.values(receipts);
  const minRead = others.length ? Math.min(...others.map((r) => r.read)) : 0;
  const minDelivered = others.length ? Math.min(...others.map((r) => Math.max(r.delivered, r.read))) : 0;

  const nameOf = useCallback(
    (uid) => info?.members.find((m) => m.id === uid)?.display_name || messagesRef.current.find((m) => m.sender_id === uid)?.sender_name || "Someone",
    [info]
  );

  // Add a message, or replace the one we already have (same id, or same client_id).
  const upsert = useCallback((msg) => {
    setMessages((list) => {
      const i = list.findIndex((m) => (m.id != null && m.id === msg.id) || (msg.client_id && m.client_id === msg.client_id));
      if (i >= 0) {
        const next = list.slice();
        next[i] = { ...msg };
        return next;
      }
      return [...list, msg];
    });
  }, []);

  // Load the chat.
  useEffect(() => {
    setReady(false);
    setMessages([]);
    setInfo(null);
    setReplyTo(null);
    setSelected(null);
    readSent.current = 0;
    stickRef.current = true;
    Promise.all([getMe(), getMessages(id)])
      .then(([me, res]) => {
        meRef.current = me.id;
        setInfo({ kind: res.kind, title: res.title, members: res.members, other: res.other, can_send: res.can_send, blocked_by_me: res.blocked_by_me });
        if (res.other) seedPresence(res.other.id, res.other.presence);
        setMessages(res.messages);
        setReceipts(toReceipts(res.receipts));
        setHasMore(res.has_more);
        setReady(true);
      })
      .catch(fail);
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tell the server I have read everything that arrived (only while the screen is visible).
  const syncRead = useCallback(() => {
    if (document.visibilityState !== "visible" || !meRef.current) return;
    const last = [...messagesRef.current].reverse().find((m) => m.id != null && m.sender_id !== meRef.current);
    if (!last || last.id <= readSent.current) return;
    readSent.current = last.id;
    markRead(id, last.id).then(refresh).catch(() => { readSent.current = 0; });
  }, [id, refresh]);

  useEffect(() => {
    messagesRef.current = messages;
    syncRead();
  }, [messages, syncRead]);

  useEffect(() => {
    document.addEventListener("visibilitychange", syncRead);
    return () => document.removeEventListener("visibilitychange", syncRead);
  }, [syncRead]);

  // Live events from the server.
  useEffect(() => {
    const bump = (uid, field, up_to) =>
      setReceipts((r) => (r[uid] ? { ...r, [uid]: { ...r[uid], [field]: Math.max(r[uid][field], up_to) } } : r));
    return subscribe((ev) => {
      if (ev.type === "message" && ev.message.conversation_id === id) {
        upsert(ev.message);
        setTypingIds((t) => t.filter((u) => u !== ev.message.sender_id));
      } else if (ev.type === "read" && ev.conversation_id === id && ev.user_id !== meRef.current) {
        bump(ev.user_id, "read", ev.up_to);
        bump(ev.user_id, "delivered", ev.up_to);
      } else if (ev.type === "delivered" && ev.conversation_id === id && ev.user_id !== meRef.current) {
        bump(ev.user_id, "delivered", ev.up_to);
      } else if (ev.type === "typing" && ev.conversation_id === id && ev.user_id !== meRef.current) {
        setTypingIds((t) => (t.includes(ev.user_id) ? t : [...t, ev.user_id]));
        clearTimeout(typingTimers.current[ev.user_id]);
        typingTimers.current[ev.user_id] = setTimeout(() => setTypingIds((t) => t.filter((u) => u !== ev.user_id)), 3000);
      } else if (ev.type === "deleted" && ev.conversation_id === id) {
        setMessages((l) => l.map((m) => (m.id === ev.message_id ? { ...m, deleted: true, body: "", media_url: null } : m)));
      } else if (ev.type === "ready") {
        // The connection came back: fetch anything we missed meanwhile.
        getMessages(id).then((res) => {
          res.messages.forEach(upsert);
          setReceipts(toReceipts(res.receipts));
        }).catch(() => {});
      }
    });
  }, [id, subscribe, upsert]);

  // Scrolling: follow new messages if at the bottom; keep position when loading older ones.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (restoreRef.current != null) {
      el.scrollTop = el.scrollHeight - restoreRef.current;
      restoreRef.current = null;
    } else if (stickRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, typingIds, ready, replyTo]);

  function onScroll() {
    const el = listRef.current;
    stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  }

  async function loadOlder() {
    const oldest = messages.find((m) => m.id != null)?.id;
    if (!oldest) return;
    try {
      const res = await getMessages(id, oldest);
      const el = listRef.current;
      restoreRef.current = el.scrollHeight - el.scrollTop;
      stickRef.current = false;
      setMessages((l) => [...res.messages, ...l]);
      setHasMore(res.has_more);
    } catch (err) {
      fail(err);
    }
  }

  function jumpTo(messageId) {
    stickRef.current = false;
    document.getElementById(`msg-${messageId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function markFailed(clientId) {
    setMessages((l) => l.map((m) => (m.client_id === clientId ? { ...m, pending: false, failed: true } : m)));
  }

  // ----- sending text -----
  async function deliver(clientId, body, replyId) {
    try {
      upsert(await sendMessage(id, body, clientId, replyId));
    } catch (err) {
      if (err.status === 401) return fail(err);
      markFailed(clientId);
      setError(err.message);
    }
  }

  function send(e) {
    e.preventDefault();
    const body = text.trim();
    if (!body || !meRef.current) return;
    const reply = replyTo;
    setText("");
    setReplyTo(null);
    setSelected(null);
    setError("");
    stickRef.current = true;
    const client_id = newClientId();
    upsert({
      id: null, client_id, conversation_id: id, sender_id: meRef.current, kind: "text", body,
      created_at: new Date().toISOString(), pending: true, reply_to: reply ? quoteOf(reply) : null,
    });
    deliver(client_id, body, reply?.id);
  }

  // ----- sending voice notes -----
  async function startRecording() {
    setError("");
    setSelected(null);
    if (!(await rec.start())) setError("Allow microphone access to record voice messages.");
  }

  async function deliverVoice(clientId) {
    const job = voiceJobs.current[clientId];
    if (!job) return;
    try {
      const saved = await sendVoice(id, job.blob, job.durationMs, clientId, job.replyId);
      delete voiceJobs.current[clientId];
      upsert(saved);
    } catch (err) {
      if (err.status === 401) return fail(err);
      markFailed(clientId);
      setError(err.message);
    }
  }

  async function sendRecording() {
    const result = await rec.finish();
    if (!result) return;
    if (result.durationMs < 800) {
      setError("Voice message too short. Hold on a little longer.");
      return;
    }
    const durationMs = Math.min(result.durationMs, MAX_MS);
    const reply = replyTo;
    setReplyTo(null);
    const client_id = newClientId();
    voiceJobs.current[client_id] = { blob: result.blob, durationMs, replyId: reply?.id };
    stickRef.current = true;
    upsert({
      id: null, client_id, conversation_id: id, sender_id: meRef.current, kind: "voice", body: "",
      duration_ms: durationMs, media_url: null, created_at: new Date().toISOString(), pending: true,
      reply_to: reply ? quoteOf(reply) : null,
    });
    deliverVoice(client_id);
  }

  // Recording stops by itself at 5 minutes and sends.
  useEffect(() => {
    if (rec.recording && rec.ms >= MAX_MS) sendRecording();
  }, [rec.ms]); // eslint-disable-line react-hooks/exhaustive-deps

  // Retry reuses the same client_id, so the server can never store it twice.
  function retry(m) {
    setError("");
    setMessages((l) => l.map((x) => (x.client_id === m.client_id ? { ...x, pending: true, failed: false } : x)));
    if (m.kind === "voice") deliverVoice(m.client_id);
    else deliver(m.client_id, m.body, m.reply_to?.id);
  }

  function onType(e) {
    setText(e.target.value);
    const now = Date.now();
    if (now - lastTypingSent.current > 2500) {
      lastTypingSent.current = now;
      sendTyping(id);
    }
  }

  // I blocked this person earlier: unblock from the chat itself.
  async function unblock() {
    try {
      await unblockUser(info.other.id);
      const res = await getMessages(id);
      setInfo((i) => ({ ...i, can_send: res.can_send, blocked_by_me: res.blocked_by_me }));
    } catch (err) {
      fail(err);
    }
  }

  // Swipe a message right (or tap it, then Reply) to answer THAT message.
  function startReply(m) {
    if (m.id == null || m.kind === "system") return;
    setReplyTo(m);
    setSelected(null);
    setTimeout(() => inputRef.current?.focus(), 0);
  }

  function toggleSelect(m) {
    if (m.id == null || m.kind === "system") return; // not saved yet, or a system line
    setSelected((s) => (s && s.id === m.id ? null : m));
  }

  const pres = info?.other ? presence[info.other.id] ?? info.other.presence : null;
  const isGroup = info?.kind === "group";

  return (
    <div className="mx-auto flex h-[100dvh] max-w-sm flex-col">
      <ChatHeader
        chatId={id}
        info={info}
        pres={pres}
        typingNames={typingIds.map(nameOf)}
        onCall={(video) => startCall(info.other, video)}
      />

      <div ref={listRef} onScroll={onScroll} className="chat-wallpaper flex-1 overflow-y-auto px-3 py-3">
        {hasMore && (
          <button type="button" onClick={loadOlder} className="mx-auto mb-3 block rounded-full bg-usmo-bubble-in px-4 py-1 text-xs text-usmo-accent shadow-card">
            Load earlier messages
          </button>
        )}
        {!ready && !error && <p className="text-center text-sm text-usmo-muted">Loading...</p>}
        {ready && messages.length === 0 && <p className="mt-10 text-center text-sm text-usmo-muted">Say hello</p>}

        {messages.map((m, i) => (
          <MessageBubble
            key={m.client_id || m.id}
            m={m}
            prev={messages[i - 1]}
            meId={meRef.current}
            nameOf={nameOf}
            isGroup={isGroup}
            minRead={minRead}
            minDelivered={minDelivered}
            selectedId={selected?.id}
            onSelect={toggleSelect}
            onReply={startReply}
            onJump={jumpTo}
            onRetry={retry}
          />
        ))}
      </div>

      {error && <p className="bg-usmo-bg px-4 py-1 text-xs text-usmo-error">{error}</p>}

      {info && !info.can_send ? (
        <div className="border-t border-usmo-line bg-usmo-bg px-4 py-4 text-center text-sm text-usmo-muted">
          {info.blocked_by_me ? (
            <>
              You blocked this contact.{" "}
              <button type="button" onClick={unblock} className="font-semibold text-usmo-accent">
                Unblock
              </button>
            </>
          ) : (
            "You can't send messages to this person right now."
          )}
        </div>
      ) : (
        <Composer
          rec={rec}
          text={text}
          onType={onType}
          onSend={send}
          onStartRecording={startRecording}
          onSendRecording={sendRecording}
          selected={selected}
          onReply={() => startReply(selected)}
          onCopy={() => {
            navigator.clipboard?.writeText(selected.body);
            setSelected(null);
          }}
          onClearSelected={() => setSelected(null)}
          onDelete={() => setSheet("delete")}
          onReport={() => setSheet("report")}
          canReport={!!selected && selected.sender_id !== meRef.current}
          replyTo={replyTo}
          replyName={replyTo ? (replyTo.sender_id === meRef.current ? "You" : nameOf(replyTo.sender_id)) : ""}
          onClearReply={() => setReplyTo(null)}
          inputRef={inputRef}
        />
      )}

      <MessageSheets
        sheet={sheet}
        message={selected}
        meId={meRef.current}
        onClose={() => setSheet(null)}
        onHide={(mid) => {
          setMessages((l) => l.filter((m) => m.id !== mid));
          setSelected(null);
          setSheet(null);
        }}
        onWipe={(mid) => {
          setMessages((l) => l.map((m) => (m.id === mid ? { ...m, deleted: true, body: "", media_url: null } : m)));
          setSelected(null);
          setSheet(null);
        }}
      />
    </div>
  );
}
