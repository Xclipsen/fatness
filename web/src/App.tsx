import { Dumbbell, History, Home, ListChecks, UserRound } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import type React from "react";
import { useEffect, useState } from "react";
import { Navigate, NavLink, Route, Routes } from "react-router-dom";
import { fetchActiveWorkout } from "./core/api/client";
import { getToken } from "./core/auth/session";
import AdminPage from "./features/admin/AdminPage";
import AuthPage from "./features/auth/AuthPage";
import HistoryPage from "./features/history/HistoryPage";
import { CardioHistoryDetailPage } from "./features/history/CardioHistoryDetailPage";
import { HistoryDetailPage } from "./features/history/HistoryDetailPage";
import ProgressPage from "./features/history/ProgressPage";
import PlanPage from "./features/plan/PlanPage";
import SettingsPage from "./features/settings/SettingsPage";
import TodayPage from "./features/today/TodayPage";
import WorkoutLoggerPage from "./features/workoutLogger/WorkoutLoggerPage";

function RequireAuth({ children }: { children: React.ReactNode }) {
  return getToken() ? children : <Navigate to="/login" replace />;
}

function Nav() {
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  const { data: activeWorkoutResult } = useQuery({ queryKey: ["activeWorkout"], queryFn: fetchActiveWorkout });
  const activeWorkout = activeWorkoutResult?.activeWorkout ?? null;
  const items = [
    ["/today", Home, "Heute"],
    ["/plan", ListChecks, "Plan"],
    ["/log", Dumbbell, "Workout"],
    ["/history", History, "Verlauf"],
    ["/settings", UserRound, "Profil"]
  ] as const;

  useEffect(() => {
    if (!activeWorkout) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [activeWorkout]);

  const elapsed = activeWorkout
    ? Math.max(0, Math.floor((now - new Date(activeWorkout.startedAt).getTime()) / 1000))
    : 0;
  const elapsedLabel = `${String(Math.floor(elapsed / 60)).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`;

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const initialHeight = viewport.height;
    const update = () => {
      const focused = document.activeElement;
      const editing = focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement || focused instanceof HTMLSelectElement;
      setKeyboardOpen(editing && initialHeight - viewport.height > 120);
    };
    viewport.addEventListener("resize", update);
    window.addEventListener("focusin", update);
    window.addEventListener("focusout", update);
    return () => {
      viewport.removeEventListener("resize", update);
      window.removeEventListener("focusin", update);
      window.removeEventListener("focusout", update);
    };
  }, []);

  return (
      <nav aria-label="Hauptnavigation" className={`bottom-nav ${keyboardOpen ? "keyboard-open" : ""}`}>
        {items.map(([to, Icon, label]) => (
          <NavLink className={({ isActive }) => `${isActive ? "active" : ""} ${to === "/log" ? "workout-nav-item" : ""}`} key={to} to={to}>
            <span className="nav-icon-wrap"><Icon size={20} />{to === "/log" && activeWorkout ? <i aria-hidden="true" /> : null}</span>
            <span>{to === "/log" && activeWorkout ? elapsedLabel : label}</span>
          </NavLink>
        ))}
      </nav>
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
      <Route path="/login" element={<AuthPage />} />
      <Route path="/register" element={<Navigate to="/login" replace />} />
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
                <Route path="/history/progress" element={<ProgressPage />} />
                <Route path="/history/cardio/:id" element={<CardioHistoryDetailPage />} />
                <Route path="/history/:id" element={<HistoryDetailPage />} />
                <Route path="/admin" element={<AdminPage />} />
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
