import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { getConnections, getConversations } from "./api.js";
import { clearSession, getToken } from "./session.js";

// The live connection to the server, shared by the whole app.
// It opens when you are logged in, closes when you log out, reconnects if the network drops,
// and keeps the chats list (and the unread badge) up to date.
const ChatContext = createContext({
  conversations: [],
  unreadTotal: 0,
  loaded: false,
  connected: false,
  presence: {},
  seedPresence: () => {},
  requestCount: 0,
  refreshRequests: async () => {},
  refresh: async () => {},
  subscribe: () => () => {},
  sendTyping: () => {},
  sendSignal: () => false,
});
export const useChat = () => useContext(ChatContext);

export function ChatProvider({ children }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [conversations, setConversations] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [connected, setConnected] = useState(false);
  const [presence, setPresence] = useState({}); // user id -> { visible, online, last_seen }
  const [requestCount, setRequestCount] = useState(0); // connection requests waiting for me

  const socketRef = useRef(null);
  const listeners = useRef(new Set()); // screens that want live events (e.g. an open chat)
  const retries = useRef(0);
  const stopped = useRef(true);
  const reconnectTimer = useRef(null);
  const refreshTimer = useRef(null);

  // Reload the chats list from the server (it knows the real unread counts).
  const refresh = useCallback(async () => {
    if (!getToken()) return;
    try {
      const list = await getConversations();
      setConversations(list);
      // Who is online right now (live "presence" events keep this fresh afterwards).
      setPresence((p) => {
        const next = { ...p };
        list.forEach((c) => {
          if (c.other) next[c.other.id] = c.other.presence;
        });
        return next;
      });
    } catch {
      /* keep the old list if the request fails */
    } finally {
      setLoaded(true);
    }
  }, []);

  // How many people are waiting for me to accept them (the number on the Requests button).
  const refreshRequests = useCallback(async () => {
    if (!getToken()) return;
    try {
      const c = await getConnections();
      setRequestCount(c.incoming.length);
    } catch {
      /* keep the old number */
    }
  }, []);

  // Many events can arrive at once; wait a moment and reload only once.
  const scheduleRefresh = useCallback(() => {
    clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(refresh, 200);
  }, [refresh]);

  const stop = useCallback(() => {
    stopped.current = true;
    clearTimeout(reconnectTimer.current);
    clearTimeout(refreshTimer.current);
    const ws = socketRef.current;
    socketRef.current = null;
    ws?.close();
    setConnected(false);
  }, []);

  const open = useCallback(() => {
    const proto = window.location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${window.location.host}/api/ws`);
    socketRef.current = ws;
    let pinger;

    // First message = who we are. (Not in the URL, so the token never ends up in logs.)
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "auth", token: getToken() }));
      // Idle connections get cut by networks and proxies; a tiny ping keeps it alive.
      pinger = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send('{"type":"ping"}'), 25000);
    };

    ws.onmessage = (e) => {
      let ev;
      try {
        ev = JSON.parse(e.data);
      } catch {
        return;
      }
      if (ev.type === "unauthorized") {
        stop();
        clearSession();
        navigate("/welcome", { replace: true });
        return;
      }
      if (ev.type === "ready") {
        setConnected(true);
        retries.current = 0;
        refresh(); // also catches anything missed while we were offline
        refreshRequests();
      }
      listeners.current.forEach((fn) => fn(ev));
      if (ev.type === "request") refreshRequests(); // someone asked, accepted or declined
      if (ev.type === "presence") {
        setPresence((p) => ({ ...p, [ev.user_id]: { visible: true, online: ev.online, last_seen: ev.last_seen } }));
      }
      if (ev.type === "message" || ev.type === "read" || ev.type === "delivered" || ev.type === "deleted") scheduleRefresh();
    };

    ws.onclose = () => {
      clearInterval(pinger);
      if (socketRef.current !== ws) return; // an old socket we already replaced
      socketRef.current = null;
      setConnected(false);
      if (stopped.current) return;
      // Try again: 1s, 2s, 4s ... up to 15s between attempts.
      const delay = Math.min(1000 * 2 ** retries.current, 15000);
      retries.current += 1;
      reconnectTimer.current = setTimeout(open, delay);
    };
  }, [navigate, refresh, refreshRequests, scheduleRefresh, stop]);

  // Logged in -> connect. Logged out -> disconnect and forget everything.
  useEffect(() => {
    if (getToken()) {
      if (stopped.current) {
        stopped.current = false;
        retries.current = 0;
        open();
      }
    } else if (!stopped.current) {
      stop();
      setConversations([]);
      setPresence({});
      setRequestCount(0);
      setLoaded(false);
    }
  }, [pathname, open, stop]);

  useEffect(() => () => stop(), [stop]);

  // An open chat screen calls subscribe(handler) to receive live events.
  const subscribe = useCallback((fn) => {
    listeners.current.add(fn);
    return () => {
      listeners.current.delete(fn);
    };
  }, []);

  const sendTyping = useCallback((conversationId) => {
    const ws = socketRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "typing", conversation_id: conversationId }));
    }
  }, []);

  // Sends any JSON message over the live connection (calls use this). False = not connected.
  const sendSignal = useCallback((payload) => {
    const ws = socketRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(payload));
    return true;
  }, []);

  // A chat screen can hand in what the server told it about someone's status.
  const seedPresence = useCallback((userId, p) => setPresence((cur) => ({ ...cur, [userId]: p })), []);

  const unreadTotal = conversations.reduce((n, c) => n + c.unread_count, 0);

  return (
    <ChatContext.Provider
      value={{ conversations, unreadTotal, loaded, connected, presence, seedPresence, requestCount, refreshRequests, refresh, subscribe, sendTyping, sendSignal }}
    >
      {children}
    </ChatContext.Provider>
  );
}
