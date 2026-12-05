import { NavLink } from "react-router-dom";

export function HistoryTabs() {
  return (
    <nav aria-label="Verlaufsansicht" className="history-tabs">
      <NavLink end to="/history">Trainings</NavLink>
      <NavLink to="/history/progress">Fortschritt</NavLink>
    </nav>
  );
}
