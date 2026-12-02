// Two variants from the template: solid red (primary) and outlined (secondary).
const styles = {
  primary:
    "bg-gradient-to-b from-usmo-red to-usmo-deep text-white shadow-red hover:brightness-110 active:brightness-90",
  secondary:
    "border border-usmo-border text-usmo-text hover:bg-usmo-raised",
  ghost: "text-usmo-accent hover:underline",
};

export default function Button({ variant = "primary", className = "", ...props }) {
  return (
    <button
      className={`w-full rounded-usmo px-4 py-3 text-sm font-semibold transition disabled:opacity-50 disabled:cursor-not-allowed ${styles[variant]} ${className}`}
      {...props}
    />
  );
}
