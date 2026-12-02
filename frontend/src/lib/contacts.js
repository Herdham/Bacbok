// Reading the phone's address book from a web page.
// Chrome on Android has the "Contact Picker": the phone shows its own contact chooser,
// the user taps which contacts to share (or "select all"), and we receive only those.
export const contactPickerSupported = () =>
  typeof navigator !== "undefined" && "contacts" in navigator && "ContactsManager" in window;

// Must be called from a button tap. Returns a flat list of raw phone numbers.
export async function pickContacts() {
  const picked = await navigator.contacts.select(["tel"], { multiple: true });
  return picked.flatMap((c) => c.tel || []);
}

// Saved numbers are usually local ("0906 070 9509"). Turn them into international form
// using the country code of the user's OWN number:
//   +2349060709509   -> unchanged          09060709509 -> +2349060709509
//   002349060709509  -> +2349060709509     9060709509  -> +2349060709509
export function normalizeContact(raw, ownDial) {
  const s = raw.replace(/[^\d+]/g, "");
  if (s.startsWith("+")) return "+" + s.replace(/\D/g, "");
  if (s.startsWith("00")) return "+" + s.slice(2);
  if (s.startsWith("0")) return "+" + ownDial + s.slice(1);
  // No prefix: it may already start with our country code, otherwise add it.
  return s.startsWith(ownDial) && s.length > ownDial.length + 6 ? "+" + s : "+" + ownDial + s;
}
