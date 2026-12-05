import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { activateGym, createGym, fetchGyms, updateGym, updateProfile } from "../../core/api/client";
import { clearSession, getUser } from "../../core/auth/session";

const studioSensitiveKeys = [["gyms"], ["trainingPlan"], ["trainingPlans"], ["workoutLogs"], ["workoutSequenceLogs"], ["activeWorkout"]];

export default function SettingsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = getUser();
  const [username, setUsername] = useState(user?.username ?? "");
  const [message, setMessage] = useState("");
  const [studioMessage, setStudioMessage] = useState("");
  const [creatingStudio, setCreatingStudio] = useState(false);
  const [newStudioName, setNewStudioName] = useState("");
  const [copyStartValues, setCopyStartValues] = useState(true);
  const [renamingStudio, setRenamingStudio] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const { data: gymsResult } = useQuery({ queryKey: ["gyms"], queryFn: fetchGyms });
  const gyms = gymsResult?.gyms ?? [];
  const activeGym = gyms.find((gym) => gym.id === gymsResult?.activeGymId) ?? gyms[0] ?? null;

  async function invalidateStudioData() {
    await Promise.all(studioSensitiveKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
  }

  const profileMutation = useMutation({
    mutationFn: () => updateProfile({ username }),
    onSuccess: () => setMessage("Username gespeichert."),
    onError: (error) => setMessage(error instanceof Error ? error.message : "Username konnte nicht gespeichert werden")
  });

  const activateGymMutation = useMutation({
    mutationFn: activateGym,
    onSuccess: async () => {
      setStudioMessage("Aktives Studio geändert.");
      await invalidateStudioData();
    },
    onError: (error) => setStudioMessage(error instanceof Error ? error.message : "Studio konnte nicht aktiviert werden")
  });

  const createGymMutation = useMutation({
    mutationFn: async () => {
      const created = await createGym({
        name: newStudioName,
        copyStartValuesFromGymId: copyStartValues ? gymsResult?.activeGymId ?? null : null
      });
      await activateGym(created.gym.id);
      return created;
    },
    onSuccess: async () => {
      setStudioMessage("Studio erstellt und aktiviert.");
      setCreatingStudio(false);
      setNewStudioName("");
      await invalidateStudioData();
    },
    onError: (error) => setStudioMessage(error instanceof Error ? error.message : "Studio konnte nicht erstellt werden")
  });

  const renameGymMutation = useMutation({
    mutationFn: () => updateGym(gymsResult!.activeGymId, { name: renameValue }),
    onSuccess: async () => {
      setStudioMessage("Studio umbenannt.");
      setRenamingStudio(false);
      await invalidateStudioData();
    },
    onError: (error) => setStudioMessage(error instanceof Error ? error.message : "Studio konnte nicht umbenannt werden")
  });

  function submitProfile(event: FormEvent) {
    event.preventDefault();
    setMessage("");
    profileMutation.mutate();
  }

  function submitNewStudio(event: FormEvent) {
    event.preventDefault();
    setStudioMessage("");
    createGymMutation.mutate();
  }

  function submitRenameStudio(event: FormEvent) {
    event.preventDefault();
    setStudioMessage("");
    renameGymMutation.mutate();
  }

  return (
    <section className="page">
      <p className="eyebrow">Konto</p>
      <h1>Einstellungen</h1>
      <article className="day-panel">
        <div className="plan-row">
          <strong>E-Mail</strong>
          <span>{user?.email ?? "Unknown"}</span>
        </div>
        <form className="settings-form" onSubmit={submitProfile}>
          <label>
            Username
            <input autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} />
          </label>
          {message ? <p className={message.includes("gespeichert") ? "success" : "error"}>{message}</p> : null}
          <button disabled={profileMutation.isPending || !username.trim()}>Username speichern</button>
        </form>
        <div className="plan-row">
          <strong>API</strong>
          <span>{import.meta.env.VITE_API_BASE_URL ?? "/api/v1"}</span>
        </div>
      </article>
      <article className="day-panel studio-panel">
        <div className="title-row">
          <div>
            <p className="eyebrow">Studios</p>
            <h2>Aktives Studio</h2>
          </div>
          {activeGym ? (
            <button
              className="secondary-button inline-action"
              type="button"
              onClick={() => {
                setRenamingStudio(true);
                setRenameValue(activeGym.name);
                setCreatingStudio(false);
              }}
            >
              Umbenennen
            </button>
          ) : null}
        </div>
        <div className="studio-row">
          <label>
            Studio
            <select
              value={gymsResult?.activeGymId ?? ""}
              onChange={(event) => {
                setStudioMessage("");
                if (event.target.value === "__new") {
                  setCreatingStudio(true);
                  setRenamingStudio(false);
                  return;
                }
                if (event.target.value && event.target.value !== gymsResult?.activeGymId) activateGymMutation.mutate(event.target.value);
              }}
            >
              {gyms.map((gym) => (
                <option key={gym.id} value={gym.id}>
                  {gym.name}{gym.id === gymsResult?.activeGymId ? " (aktiv)" : ""}
                </option>
              ))}
              <option value="__new">+ Neues Studio</option>
            </select>
          </label>
        </div>
        {creatingStudio ? (
          <form className="studio-create-dialog" onSubmit={submitNewStudio}>
            <label>
              Name
              <input value={newStudioName} onChange={(event) => setNewStudioName(event.target.value)} />
            </label>
            <label className="checkbox-row">
              <input checked={copyStartValues} type="checkbox" onChange={(event) => setCopyStartValues(event.target.checked)} />
              Startwerte vom aktuellen Studio übernehmen
            </label>
            <p className="studio-meta">Deine Trainingshistorie bleibt getrennt.</p>
            <div className="editor-actions">
              <button disabled={createGymMutation.isPending || !newStudioName.trim()}>Studio erstellen</button>
              <button className="secondary-button" type="button" onClick={() => setCreatingStudio(false)}>Abbrechen</button>
            </div>
          </form>
        ) : null}
        {renamingStudio && activeGym ? (
          <form className="studio-create-dialog" onSubmit={submitRenameStudio}>
            <label>
              Studioname
              <input value={renameValue} onChange={(event) => setRenameValue(event.target.value)} />
            </label>
            <div className="editor-actions">
              <button disabled={renameGymMutation.isPending || !renameValue.trim()}>Speichern</button>
              <button className="secondary-button" type="button" onClick={() => setRenamingStudio(false)}>Abbrechen</button>
            </div>
          </form>
        ) : null}
        {studioMessage ? <p className={studioMessage.includes("konnte") || studioMessage.includes("Beende") ? "error" : "success"}>{studioMessage}</p> : null}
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
