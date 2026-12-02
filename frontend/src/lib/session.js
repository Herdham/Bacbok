// The login token lives in the browser's localStorage so the user stays signed in.
// (Trade-off: any script on the page could read it, which is why we keep the app free
// of third-party scripts. Part 5 adds logout and device management.)
const KEY = "usmo_token";

export const getToken = () => localStorage.getItem(KEY);
export const saveToken = (token) => localStorage.setItem(KEY, token);
export const clearSession = () => localStorage.removeItem(KEY);
