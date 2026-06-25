import { useNavigate } from "react-router-dom";
import { clearSession, getUser } from "../../core/auth/session";

export default function SettingsPage() {
  const navigate = useNavigate();
  const user = getUser();

  return (
    <section className="page">
      <p className="eyebrow">Konto</p>
      <h1>Einstellungen</h1>
      <article className="day-panel">
        <div className="plan-row">
          <strong>E-Mail</strong>
          <span>{user?.email ?? "Unknown"}</span>
        </div>
        <div className="plan-row">
          <strong>API</strong>
          <span>{import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000/api/v1"}</span>
        </div>
      </article>
      <button
        className="danger"
        onClick={() => {
          clearSession();
          navigate("/login");
        }}
      >
        Ausloggen
      </button>
    </section>
  );
}
