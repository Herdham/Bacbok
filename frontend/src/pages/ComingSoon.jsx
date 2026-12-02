import Screen from "../components/Screen.jsx";
import BackButton from "../components/BackButton.jsx";

// Placeholder for screens built in later parts. "back" is optional.
export default function ComingSoon({ title, back }) {
  return (
    <Screen>
      {back && <BackButton to={back} />}
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="mt-2 text-sm text-usmo-muted">This screen is built in an upcoming part.</p>
      </div>
    </Screen>
  );
}
