import { FormEvent, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { login } from "../../core/api/client";

export default function AuthPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const preserved = location.state as { email?: string; notice?: string } | null;
  const [email, setEmail] = useState(preserved?.email ?? "");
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
      await login(email, password);
      navigate("/today");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Login fehlgeschlagen";
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
        <section className="auth-panel">
          <p className="eyebrow">Fatness</p>
          <h1>Einloggen</h1>
        <form onSubmit={submit}>
          <label>
            E-Mail
            <input autoComplete="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          <label>
            Passwort
            <input
              autoComplete="current-password"
              minLength={8}
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          {notice ? <p className="notice">{notice}</p> : null}
          {error ? <p className="error">{error}</p> : null}
          <button disabled={loading}>{loading ? "Lädt..." : "Einloggen"}</button>
        </form>
      </section>
    </main>
  );
}
