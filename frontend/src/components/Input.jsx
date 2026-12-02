// Dark text field with a label, used for phone, email, name and username fields.
export default function Input({ label, className = "", ...props }) {
  return (
    <label className="block text-left">
      {label && <span className="mb-1 block text-xs text-usmo-muted">{label}</span>}
      <input
        className={`w-full rounded-usmo border border-usmo-line bg-usmo-field px-4 py-3 text-sm outline-none placeholder:text-usmo-muted focus:border-usmo-red ${className}`}
        {...props}
      />
    </label>
  );
}
