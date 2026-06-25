import { Dumbbell, History, Home, ListChecks, Settings } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type React from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { fetchActiveWorkout } from "./core/api/client";
import { getToken } from "./core/auth/session";
import AuthPage from "./features/auth/AuthPage";
import HistoryPage from "./features/history/HistoryPage";
import PlanPage from "./features/plan/PlanPage";
import SettingsPage from "./features/settings/SettingsPage";
import TodayPage from "./features/today/TodayPage";
import WorkoutLoggerPage from "./features/workoutLogger/WorkoutLoggerPage";

function RequireAuth({ children }: { children: React.ReactNode }) {
  return getToken() ? children : <Navigate to="/login" replace />;
}

function Nav() {
  const location = useLocation();
  const [navCollapsed, setNavCollapsed] = useState(false);
  const { data: activeWorkoutResult } = useQuery({ queryKey: ["activeWorkout"], queryFn: fetchActiveWorkout });
  const activeWorkout = activeWorkoutResult?.activeWorkout ?? null;
  const items = [
    ["/today", Home, "Heute"],
    ["/plan", ListChecks, "Plan"],
    ["/log", Dumbbell, "Loggen"],
    ["/history", History, "Verlauf"],
    ["/settings", Settings, "Konto"]
  ] as const;

  useEffect(() => {
    setNavCollapsed(false);
  }, [location.pathname]);

  useEffect(() => {
    let lastY = window.scrollY;
    let ticking = false;

    function updateNavState() {
      const currentY = window.scrollY;
      const delta = currentY - lastY;

      if (currentY < 80 || delta < -8) {
        setNavCollapsed(false);
      } else if (delta > 12) {
        setNavCollapsed(true);
      }

      lastY = currentY;
      ticking = false;
    }

    function onScroll() {
      if (window.innerWidth >= 820 || ticking) return;
      ticking = true;
      window.requestAnimationFrame(updateNavState);
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <>
      {activeWorkout ? (
        <div className="active-workout-bar">
          <Link to="/log">
            <span>Laufendes Training</span>
            <strong>{activeWorkout.trainingDay.title}</strong>
          </Link>
          <Link className="active-finish-link" to="/log?finish=1">Beenden</Link>
        </div>
      ) : null}
      <nav className={`bottom-nav${navCollapsed ? " is-collapsed" : ""}`}>
        {items.map(([to, Icon, label]) => (
          <Link className={location.pathname.startsWith(to) ? "active" : ""} key={to} to={to}>
            <Icon size={20} />
            <span>{label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-shell">
      <main>{children}</main>
      <Nav />
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />
      <Route
        path="/*"
        element={
          <RequireAuth>
            <Shell>
              <Routes>
                <Route path="/today" element={<TodayPage />} />
                <Route path="/plan" element={<PlanPage />} />
                <Route path="/log" element={<WorkoutLoggerPage />} />
                <Route path="/history" element={<HistoryPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/today" replace />} />
              </Routes>
            </Shell>
          </RequireAuth>
        }
      />
    </Routes>
  );
}
