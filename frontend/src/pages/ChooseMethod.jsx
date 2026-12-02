import { Link, useNavigate } from "react-router-dom";
import Screen from "../components/Screen.jsx";
import BackButton from "../components/BackButton.jsx";
import MethodCard from "../components/MethodCard.jsx";

const PhoneIcon = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="7" y="2" width="10" height="20" rx="2" />
    <path d="M11 18h2" />
  </svg>
);
const MailIcon = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="M3 7l9 6 9-6" />
  </svg>
);

// Screen 3. Used for both "signup" and "login"; only the wording and links change.
export default function ChooseMethod({ mode = "signup" }) {
  const navigate = useNavigate();
  const isLogin = mode === "login";

  return (
    <Screen>
      <BackButton to="/welcome" />

      <div className="mt-6">
        <h1 className="text-2xl font-bold">{isLogin ? "Welcome back" : "Create your account"}</h1>
        <p className="mt-1 text-sm text-usmo-muted">
          {isLogin ? "Choose how you registered" : "Choose how you'd like to register"}
        </p>
      </div>

      <div className="mt-8 space-y-4">
        <MethodCard
          icon={PhoneIcon}
          title="Continue with Phone Number"
          hint="Get a verification code via SMS"
          onClick={() => navigate(`/${mode}/phone`)}
        />
        <MethodCard
          icon={MailIcon}
          title="Continue with Email"
          hint="Get a verification code via email"
          onClick={() => navigate(`/${mode}/email`)}
        />
      </div>

      <p className="mt-auto pt-8 text-center text-sm text-usmo-muted">
        {isLogin ? "Don't have an account? " : "Already have an account? "}
        <Link to={isLogin ? "/signup" : "/login"} className="font-semibold text-usmo-accent">
          {isLogin ? "Sign up" : "Log in"}
        </Link>
      </p>
    </Screen>
  );
}
