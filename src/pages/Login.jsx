// src/pages/Login.jsx

import { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "../firebase";
import logo from "../assets/coreforge-logo-finance.png";
import { useThemeLogo } from "../theme";
import "./Login.css";

function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  // Came from an email or notification link? Go back there after signing in.
  const from = location.state?.from && location.state.from.startsWith("/") ? location.state.from : "/briefing";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const themeLogo = useThemeLogo(); // null on Ember → original logo

  const handleSubmit = async () => {
    setError("");

    if (!email || !password) {
      setError("Enter both email and password.");
      return;
    }

    setLoading(true);

    try {
      await signInWithEmailAndPassword(auth, email, password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(mapAuthError(err.code));
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      handleSubmit();
    }
  };

  return (
    <div className="login-page">
      <div className="cf-backdrop" aria-hidden="true"><i className="cf-decal cf-decal-a" /><i className="cf-decal cf-decal-b" /></div>
      <div className="login-panel">
        <div className="login-brand">
          <img src={themeLogo ? themeLogo.logo : logo} alt="Core Forge — We build. You grow." className={"login-logo" + (themeLogo ? " is-themed" : "")} />
        </div>

        <div className="login-title">Sign In</div>

        {error && <div className="login-error">{error}</div>}

        <div className="login-field">
          <label className="login-label" htmlFor="email">
            Email
          </label>
          <input
            id="email"
            className="login-input"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onKeyDown={handleKeyDown}
            autoComplete="email"
            disabled={loading}
          />
        </div>

        <div className="login-field">
          <label className="login-label" htmlFor="password">
            Password
          </label>
          <input
            id="password"
            className="login-input"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={handleKeyDown}
            autoComplete="current-password"
            disabled={loading}
          />
        </div>

        <button
          className="login-button"
          onClick={handleSubmit}
          disabled={loading}
        >
          {loading ? "Signing In…" : "Sign In"}
        </button>

        <div className="login-footer">CORE / SECURE ACCESS</div>
      </div>
    </div>
  );
}

function mapAuthError(code) {
  switch (code) {
    case "auth/invalid-email":
      return "That email address is not valid.";
    case "auth/user-disabled":
      return "This account has been disabled.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "Incorrect email or password.";
    case "auth/too-many-requests":
      return "Too many attempts. Try again later.";
    default:
      return "Sign in failed. Please try again.";
  }
}

export default Login;