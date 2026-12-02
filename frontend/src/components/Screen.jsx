// Shared page shell: centers content in a phone-width column on every device,
// and can draw the red glow seen at the bottom of the splash/welcome screens.
export default function Screen({ children, glow = false, className = "" }) {
  return (
    <div className="relative min-h-screen overflow-hidden">
      {glow && (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2"
          style={{
            background:
              "radial-gradient(ellipse at bottom, rgb(var(--primary) / 0.28), transparent 70%)",
          }}
        />
      )}
      <main
        className={`relative mx-auto flex min-h-screen w-full max-w-sm flex-col px-6 py-8 ${className}`}
      >
        {children}
      </main>
    </div>
  );
}
