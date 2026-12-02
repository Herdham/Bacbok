import { useState } from "react";
import { acceptRequest, sendRequest } from "./api.js";
import { useChat } from "./chat.jsx";

// Shared by every screen that lists people (search results, contacts).
// "Request" and "Accept" buttons call these, and the row updates in place.
export function usePersonActions(setList, onError) {
  const [busyId, setBusyId] = useState(null);
  const { refreshRequests } = useChat();

  const patch = (id, changes) =>
    setList((list) => list.map((p) => (p.id === id ? { ...p, ...changes } : p)));

  async function request(person) {
    setBusyId(person.id);
    try {
      const res = await sendRequest(person.id);
      patch(
        person.id,
        res.status === "connected"
          ? { relation: "connected", action: "message" }
          : { relation: "pending_sent", action: "pending" }
      );
    } catch (err) {
      onError(err);
    } finally {
      setBusyId(null);
    }
  }

  async function accept(person) {
    setBusyId(person.id);
    try {
      await acceptRequest(person.connection_id);
      patch(person.id, { relation: "connected", action: "message" });
      refreshRequests();
    } catch (err) {
      onError(err);
    } finally {
      setBusyId(null);
    }
  }

  return { busyId, request, accept };
}
