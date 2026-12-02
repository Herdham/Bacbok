// The message status marks, like WhatsApp:
//   sent      -> one tick
//   delivered -> two ticks (their phone has it)
//   read      -> two BLUE ticks (they opened it)
// Both ticks of the double mark are the SAME shape, just moved 4.8 to the right,
// so they line up perfectly. Grey ticks use the surrounding text colour.
export default function Ticks({ status, onBubble = false, className = "" }) {
  const read = status === "read";
  const blue = read ? (onBubble ? "text-usmo-tick" : "text-sky-500") : "";
  return (
    <svg
      width="18"
      height="11"
      viewBox="0 0 18 11"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`${blue} ${className}`}
      aria-label={status}
    >
      {status === "sent" ? (
        <path d="M3.4 6l3.2 3.2L12.6 2" />
      ) : (
        <>
          <path d="M1 6l3.2 3.2L10.2 2" />
          <path d="M5.8 6l3.2 3.2L15 2" />
        </>
      )}
    </svg>
  );
}
