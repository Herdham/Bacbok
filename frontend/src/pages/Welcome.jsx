import { useNavigate } from "react-router-dom";
import Screen from "../components/Screen.jsx";
import Logo from "../components/Logo.jsx";
import Button from "../components/Button.jsx";

// Screen 2: the landing page. Two doors: new account or existing account.
export default function Welcome() {
  const navigate = useNavigate();

  return (
    <Screen glow>
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <Logo size={110} showWord />
        <h1 className="mt-6 text-lg font-semibold">Your world. Connected.</h1>
        <p className="mt-2 text-sm text-usmo-muted">
          Chat, call, post and explore.
          <br />
          All in one place.
        </p>
      </div>

      <div className="space-y-3">
        <Button onClick={() => navigate("/signup")}>Get Started</Button>
        <Button variant="secondary" onClick={() => navigate("/login")}>
          Log In
        </Button>
        <p className="pt-2 text-center text-xs text-usmo-muted">
          By continuing, you agree to our <br />
          Terms of Service and Privacy Policy.
        </p>
      </div>
    </Screen>
  );
}
