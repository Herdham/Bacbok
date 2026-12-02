// The logo PNG has a black background, so "mix-blend-screen" makes the black
// disappear on our dark surfaces and only the red bird shows.
export default function Logo({ size = 96, showWord = false }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <img
        src="/usmo-logo-3.png"
        alt="Bacbok"
        style={{ width: size }}
        className="select-none"
        draggable="false"
      />
      {showWord && (
        <span className="text-3xl font-bold tracking-[0.2em]">Bacbok</span>
      )}
    </div>
  );
}
