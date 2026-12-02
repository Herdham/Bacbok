import { getToken, clearSession } from "./session.js";

const BASE = import.meta.env.VITE_API_URL || "";

// Every failed request becomes one of these, with the server's friendly message.
export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// The single function that talks to Rust. auth:true adds the login token.
async function request(path, { method = "GET", body, raw, auth = false } = {}) {
  const headers = {};
  if (body) headers["Content-Type"] = "application/json";
  if (raw) headers["Content-Type"] = raw.type; // sending a file as-is (profile photo)
  if (auth) headers.Authorization = `Bearer ${getToken()}`;

  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: raw ? raw : body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "network", "Can't reach the server. Check your connection.");
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // A rejected token means the session is gone, so forget it.
    if (res.status === 401 && auth) clearSession();
    throw new ApiError(res.status, data.error || "error", data.message || "Something went wrong.");
  }
  return data;
}

export const getHealth = () => request("/api/health");
export const requestCode = (channel, identifier) =>
  request("/api/auth/request-code", { method: "POST", body: { channel, identifier } });
export const verifyCode = (channel, identifier, code) =>
  request("/api/auth/verify-code", { method: "POST", body: { channel, identifier, code } });
export const getMe = () => request("/api/me", { auth: true });
export const saveProfile = (display_name, username, bio) =>
  request("/api/me/profile", { method: "PUT", auth: true, body: { display_name, username, bio } });

// ----- Part 5: settings, privacy, devices -----
export const logout = () => request("/api/auth/logout", { method: "POST", auth: true });
export const logoutOthers = () => request("/api/auth/logout-others", { method: "POST", auth: true });
export const getPrivacy = () => request("/api/me/privacy", { auth: true });
export const updatePrivacy = (privacy) =>
  request("/api/me/privacy", { method: "PUT", auth: true, body: privacy });
export const getSessions = () => request("/api/me/sessions", { auth: true });
export const revokeSession = (id) =>
  request(`/api/me/sessions/${id}`, { method: "DELETE", auth: true });

// ----- Part 6: discovery, contacts, connection requests -----
export const searchPeople = (params) =>
  request(`/api/discover/search?${new URLSearchParams(params)}`, { auth: true });
export const getContacts = () => request("/api/contacts", { auth: true });
export const syncContacts = (numbers) =>
  request("/api/contacts/sync", { method: "POST", auth: true, body: { numbers } });
export const getConnections = () => request("/api/connections", { auth: true });
export const sendRequest = (user_id) =>
  request("/api/connection-requests", { method: "POST", auth: true, body: { user_id } });
export const acceptRequest = (id) =>
  request(`/api/connection-requests/${id}/accept`, { method: "POST", auth: true });
export const removeRequest = (id) =>
  request(`/api/connection-requests/${id}`, { method: "DELETE", auth: true });

// ----- Part 7: profiles, photo, follow -----
export const getProfile = (id) => request(`/api/users/${id}`, { auth: true });
export const follow = (id) => request(`/api/users/${id}/follow`, { method: "POST", auth: true });
export const unfollow = (id) => request(`/api/users/${id}/follow`, { method: "DELETE", auth: true });
export const getFollowers = (id) => request(`/api/users/${id}/followers`, { auth: true });
export const getFollowing = (id) => request(`/api/users/${id}/following`, { auth: true });
export const uploadAvatar = (blob) =>
  request("/api/me/avatar", { method: "PUT", auth: true, raw: blob });
export const deleteAvatar = () => request("/api/me/avatar", { method: "DELETE", auth: true });

// ----- Part 8: chat -----
export const getConversations = () => request("/api/conversations", { auth: true });
export const openDirect = (user_id) =>
  request("/api/direct-chats", { method: "POST", auth: true, body: { user_id } });
export const getMessages = (id, before) =>
  request(`/api/conversations/${id}/messages${before ? `?before=${before}` : ""}`, { auth: true });
export const sendMessage = (id, body, client_id, reply_to) =>
  request(`/api/conversations/${id}/messages`, { method: "POST", auth: true, body: { body, client_id, reply_to } });
export const markRead = (id, up_to) =>
  request(`/api/conversations/${id}/read`, { method: "POST", auth: true, body: { up_to } });

// ----- Part 8.5: voice notes -----
// The recording itself is the request body; the details travel in the address.
export const sendVoice = (id, blob, duration_ms, client_id, reply_to) => {
  const q = new URLSearchParams({ duration_ms, client_id });
  if (reply_to) q.set("reply_to", reply_to);
  return request(`/api/conversations/${id}/voice?${q}`, { method: "POST", auth: true, raw: blob });
};

// ----- Part 9: groups -----
export const getGroupCandidates = () => request("/api/group-candidates", { auth: true });
export const createGroup = (name, member_ids) =>
  request("/api/groups", { method: "POST", auth: true, body: { name, member_ids } });
export const getGroup = (id) => request(`/api/groups/${id}`, { auth: true });
export const renameGroup = (id, name) =>
  request(`/api/groups/${id}`, { method: "PUT", auth: true, body: { name } });
export const addGroupMembers = (id, user_ids) =>
  request(`/api/groups/${id}/members`, { method: "POST", auth: true, body: { user_ids } });
export const removeGroupMember = (id, uid) =>
  request(`/api/groups/${id}/members/${uid}`, { method: "DELETE", auth: true });
export const setGroupRole = (id, uid, role) =>
  request(`/api/groups/${id}/members/${uid}`, { method: "PUT", auth: true, body: { role } });
export const leaveGroup = (id) => request(`/api/groups/${id}/leave`, { method: "POST", auth: true });

// ----- Part 9b: block, report, delete -----
export const blockUser = (id) => request(`/api/users/${id}/block`, { method: "POST", auth: true });
export const unblockUser = (id) => request(`/api/users/${id}/block`, { method: "DELETE", auth: true });
export const getBlocks = () => request("/api/blocks", { auth: true });
export const reportUser = (user_id, reason, details, message_id) =>
  request("/api/reports", { method: "POST", auth: true, body: { user_id, reason, details, message_id } });
export const deleteMessage = (id, scope) =>
  request(`/api/messages/${id}?scope=${scope}`, { method: "DELETE", auth: true });

// ----- Part 10: calls -----
export const getCalls = () => request("/api/calls", { auth: true });
export const getIceServers = () => request("/api/ice-servers", { auth: true });
