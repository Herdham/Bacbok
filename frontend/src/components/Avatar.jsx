// A round avatar: the person's photo if they have one, otherwise their first letter.
// status: "online" -> green dot, "offline" -> grey dot, nothing -> no dot.
export default function Avatar({ name, src, size = 44, status }) {
  const inner = src ? (
    <img
      src={src}
      alt=""
      style={{ width: size, height: size }}
      className="shrink-0 rounded-full object-cover"
    />
  ) : (
    <div
      style={{ width: size, height: size, fontSize: size * 0.4 }}
      className="flex shrink-0 items-center justify-center rounded-full bg-usmo-red/20 font-semibold text-usmo-accent"
    >
      {(name || "?").charAt(0).toUpperCase()}
    </div>
  );
  if (!status) return inner;

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      {inner}
      <span
        style={{ width: size * 0.28, height: size * 0.28 }}
        className={`absolute bottom-0 right-0 rounded-full border-2 border-usmo-bg ${
          status === "online" ? "bg-usmo-success" : "bg-usmo-muted"
        }`}
      />
    </div>
  );
}
