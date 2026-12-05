import { FormEvent, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { login, register } from "../../core/api/client";

export default function AuthPage({ mode }: { mode: "login" | "register" }) {
  const navigate = useNavigate();
  const location = useLocation();
  const preserved = location.state as { email?: string; notice?: string } | null;
  const [identifier, setIdentifier] = useState(preserved?.email ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(preserved?.notice ?? "");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);
    try {
      if (mode === "login") {
        const user = await login(identifier, password);
        navigate(user.onboardingCompletedAt ? "/today" : "/onboarding");
      } else {
        await register(identifier, password);
        navigate("/onboarding");
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Login fehlgeschlagen";
      if (mode === "register") {
        navigate("/login", {
          replace: true,
          state: {
            email: identifier,
            notice: "Registrierung fehlgeschlagen. Bitte prüfe deine Daten oder logge dich ein."
          }
        });
        return;
      }
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-panel">
        <p className="eyebrow">Fatness</p>
        <h1>{mode === "login" ? "Einloggen" : "Konto erstellen"}</h1>
        <form onSubmit={submit}>
          <label>
            {mode === "login" ? "E-Mail oder Username" : "E-Mail"}
            <input
              autoComplete={mode === "login" ? "username" : "email"}
              type={mode === "login" ? "text" : "email"}
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
            />
          </label>
          <label>
            Passwort
            <input
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              minLength={8}
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          {notice ? <p className="notice">{notice}</p> : null}
          {error ? <p className="error">{error}</p> : null}
          <button disabled={loading}>{loading ? "Lädt..." : mode === "login" ? "Einloggen" : "Registrieren"}</button>
        </form>
        <Link to={mode === "login" ? "/register" : "/login"}>
          {mode === "login" ? "Noch kein Konto?" : "Schon ein Konto?"}
        </Link>
      </section>
    </main>
  );
}
