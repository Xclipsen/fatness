import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { login, register } from "../../core/api/client";

export default function AuthPage({ mode }: { mode: "login" | "register" }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (mode === "login") await login(email, password);
      else await register(email, password);
      navigate("/today");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login fehlgeschlagen");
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
            E-Mail
            <input autoComplete="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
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
