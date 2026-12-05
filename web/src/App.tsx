import { Dumbbell, History, Home, ListChecks, Settings, Shield, Utensils } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import type React from "react";
import { useEffect, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { fetchActiveWorkout } from "./core/api/client";
import { getToken, getUser } from "./core/auth/session";
import AdminPage from "./features/admin/AdminPage";
import AuthPage from "./features/auth/AuthPage";
import HistoryPage from "./features/history/HistoryPage";
import OnboardingPage from "./features/onboarding/OnboardingPage";
import NutritionPage from "./features/nutrition/NutritionPage";
import PlanPage from "./features/plan/PlanPage";
import SettingsPage from "./features/settings/SettingsPage";
import TodayPage from "./features/today/TodayPage";
import WorkoutLoggerPage from "./features/workoutLogger/WorkoutLoggerPage";

function RequireAuth({ children }: { children: React.ReactNode }) {
  return getToken() ? children : <Navigate to="/login" replace />;
}

function RequireOnboarding({ children }: { children: React.ReactNode }) {
  const user = getUser();
  return user?.onboardingCompletedAt === null ? <Navigate to="/onboarding" replace /> : children;
}

function Nav() {
  const location = useLocation();
  const user = getUser();
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const { data: activeWorkoutResult } = useQuery({ queryKey: ["activeWorkout"], queryFn: fetchActiveWorkout });
  const activeWorkout = activeWorkoutResult?.activeWorkout ?? null;
  const items = [
    ["/today", Home, "Heute"],
    ["/plan", ListChecks, "Plan"],
    ["/log", Dumbbell, "Loggen"],
    ["/nutrition", Utensils, "Essen"],
    ["/history", History, "Übersicht"],
    ...(user?.role === "ADMIN" ? [["/admin", Shield, "Admin"] as const] : []),
    ["/settings", Settings, "Konto"]
  ] as const;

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
    <>
      {activeWorkout && !location.pathname.startsWith("/log") ? (
        <div className="active-workout-bar">
          <Link to="/log">
            <span>Laufendes Training</span>
            <strong>{activeWorkout.trainingDay.title}</strong>
          </Link>
          <Link className="active-finish-link" to="/log?finish=1">Beenden</Link>
        </div>
      ) : null}
      <nav className={`bottom-nav ${keyboardOpen ? "keyboard-open" : ""}`}>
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
        path="/onboarding"
        element={
          <RequireAuth>
            <OnboardingPage />
          </RequireAuth>
        }
      />
      <Route
        path="/*"
        element={
          <RequireAuth>
            <RequireOnboarding>
              <Shell>
                <Routes>
                  <Route path="/today" element={<TodayPage />} />
                  <Route path="/plan" element={<PlanPage />} />
                  <Route path="/log" element={<WorkoutLoggerPage />} />
                  <Route path="/nutrition" element={<NutritionPage />} />
                  <Route path="/history" element={<HistoryPage />} />
                  <Route path="/admin" element={<AdminPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="*" element={<Navigate to="/today" replace />} />
                </Routes>
              </Shell>
            </RequireOnboarding>
          </RequireAuth>
        }
      />
    </Routes>
  );
}
