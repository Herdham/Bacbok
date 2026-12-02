// Six boxes that look like the template, but underneath it is ONE invisible input.
// That single input is what makes phone keyboards, paste and SMS auto-fill work.
export default function CodeInput({ value, onChange, disabled }) {
  return (
    <div className="relative">
      <div className="flex gap-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className={`flex h-14 flex-1 items-center justify-center rounded-usmo border bg-usmo-field text-xl font-semibold ${
              i === value.length ? "border-usmo-red" : "border-usmo-line"
            }`}
          >
            {value[i] ?? ""}
          </div>
        ))}
      </div>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        maxLength={6}
        disabled={disabled}
        aria-label="6-digit code"
        className="absolute inset-0 h-full w-full opacity-0"
      />
    </div>
  );
}
