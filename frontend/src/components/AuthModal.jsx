import { useEffect, useState } from "react";
import { loginUser, registerUser } from "../services/api";

function detectBrowserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
  } catch {
    return "Asia/Kolkata";
  }
}

export default function AuthModal({ initialMode = "login", onClose, onSuccess }) {
  const [mode, setMode] = useState(initialMode);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape" && !submitting) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, submitting]);

  function switchMode(nextMode) {
    setMode(nextMode);
    setError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    const trimmedEmail = email.trim();
    const trimmedName = displayName.trim();

    if (!trimmedEmail || !password) {
      setError("Please enter your email and password.");
      return;
    }

    if (mode === "register") {
      if (!trimmedName) {
        setError("Please enter your name.");
        return;
      }
      if (password.length < 8) {
        setError("Password must be at least 8 characters long.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const result =
        mode === "register"
          ? await registerUser({
              email: trimmedEmail,
              password,
              displayName: trimmedName,
              timezone: detectBrowserTimezone(),
            })
          : await loginUser({
              email: trimmedEmail,
              password,
            });

      if (onSuccess) {
        onSuccess(result.user);
      }
      onClose();
    } catch (err) {
      const message =
        err?.response?.data?.error ||
        err?.message ||
        "Unable to complete request. Please try again.";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="nv-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="nv-auth-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div className="nv-modal-panel">
        <div className="nv-modal-header">
          <div>
            <h2 id="nv-auth-modal-title" className="nv-modal-title">
              {mode === "register" ? "Create an account" : "Sign in to NutriVision"}
            </h2>
            <p className="nv-modal-subtitle">
              Optional — needed only to save and review your daily packaged-food intake.
            </p>
          </div>
          <button
            type="button"
            className="nv-modal-close"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close sign-in dialog"
          >
            &times;
          </button>
        </div>

        <div className="nv-auth-tabs" role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "login"}
            className={`nv-auth-tab ${mode === "login" ? "is-active" : ""}`}
            onClick={() => switchMode("login")}
            disabled={submitting}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "register"}
            className={`nv-auth-tab ${mode === "register" ? "is-active" : ""}`}
            onClick={() => switchMode("register")}
            disabled={submitting}
          >
            Create account
          </button>
        </div>

        <form className="nv-auth-form" onSubmit={handleSubmit} noValidate>
          {mode === "register" && (
            <label className="nv-auth-field">
              <span>Name</span>
              <input
                type="text"
                name="displayName"
                autoComplete="name"
                placeholder="Your name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                disabled={submitting}
                required
              />
            </label>
          )}

          <label className="nv-auth-field">
            <span>Email</span>
            <input
              type="email"
              name="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={submitting}
              required
            />
          </label>

          <label className="nv-auth-field">
            <span>Password</span>
            <input
              type="password"
              name="password"
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              placeholder={mode === "register" ? "At least 8 characters" : "Enter your password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={submitting}
              required
            />
          </label>

          {error && (
            <p className="nv-auth-error" role="alert">
              {error}
            </p>
          )}

          <div className="nv-auth-actions">
            <button
              type="submit"
              className="nv-auth-submit"
              disabled={submitting}
            >
              {submitting
                ? mode === "register"
                  ? "Creating account..."
                  : "Signing in..."
                : mode === "register"
                ? "Create account"
                : "Sign in"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}