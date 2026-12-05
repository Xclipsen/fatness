# Fatness App Fortschritt

## Current Goal

Mobile-first Web-App fuer den 6er-PPL-Trainingsplan bauen, mit Training-Logging, Progressionsempfehlungen, E-Mail-Login und eigener Backend-API fuer den VPS.

## Progress

- Switched from iOS app to web app because no Mac/Xcode is available.
- Created a React + Vite + TypeScript frontend in `web/`.
- Created a custom Node.js + TypeScript + PostgreSQL backend in `api/`.
- Added Docker Compose deployment for web, API, and Postgres.
- Added Prisma schema, initial migration, and seed data.
- Added auth, training plan, workout log, and progression API routes.
- Added mobile-first screens for login/register, today, plan, workout logging, history, and settings.
- Added PWA manifest/service worker generation.
- Training plan source: 6-day PPL plan from the initial user request.
- v1 auth: email/password.
- v1 workout tracking: advanced set logging.
- v1 offline behavior: cached read-only plan/history.
- Verified: API tests pass, API build passes, web build passes.
- Aktuelle Trainingslogik: nicht an Wochentage gebunden. Die Folge startet mit Push A und springt nach jedem geloggten Training weiter.
- Aktuelle Pausenlogik: Aufwaermsaetze 90 Sekunden, alle Arbeitssaetze 3 Minuten.
- Dashboard: zeigt den aktiven Trainingsplan, die naechste Trainingseinheit und geloggte Wochen mit `x/6` Einheiten.
- Dashboard-Karte der naechsten Einheit zeigt nur noch die Uebungsanzahl, keine Pausenhinweise.
- Wochenansicht: jede Woche zeigt alle 6 geplanten Einheiten, auch wenn sie noch offen sind.
- Vorschau: es wird immer mindestens die aktive Woche plus die naechste Woche im Voraus angezeigt.
- Startlogik: eine offene Einheit muss explizit ueber `Starten` begonnen werden; nur die naechste faellige Einheit bekommt den Start-Button.
- Gestartete Trainings werden pro Account als `ActiveWorkout` im Backend gespeichert und beim Beenden automatisch geschlossen.
- Abgeschlossene Einheiten zeigen z.B. `Push A abgeschlossen am ...`.
- Trainingsansicht: zeigt jede Uebung mit Aufwaermsatz und Arbeitssaetzen inklusive Pausenzeit und Eingabefeldern.
- Trainingsansicht: Uebungen sind standardmaessig eingeklappt und koennen einzeln geoeffnet werden.
- RIR wurde aus der Trainings-UI entfernt.
- Satzparameter werden nur geoeffnet, wenn ein konkreter Satz angetippt wird.
- Der Satzparameter-Editor ist ein dunkles Bottom-Sheet mit Wiederholungen und Gewicht als Swipe-Felder plus Tastatureingabe.
- Nach `Training beenden` erscheint eine Zusammenfassung mit Trainingsdauer, bewegtem Gewicht in kg, Uebungen, Saetzen und Wiederholungen.
- Trainingsdauer wird automatisch ab Startzeit getrackt und beim Beenden gespeichert.
- Trainingsplan-Seite ist editierbar: Uebungen koennen hinzugefuegt, geloescht und in Satz-/Wiederholungswerten geaendert werden.
- Der aktuelle 6er-PPL-Plan ist der globale Standardplan.
- Jeder Account bekommt beim ersten Plan-Zugriff automatisch eine eigene Kopie dieses Standardplans.
- Plan-Edits werden nur in der Account-eigenen Kopie gespeichert und gelten fuer zukuenftige Trainingseinheiten dieses Users.
- Verifiziert: User A kann seinen Plan aendern, User B sieht weiterhin den unveraenderten Standardplan.

## Where To Find Things

- `web/`: React frontend.
- `web/src/data/training_plan.json`: bundled copy of the PPL plan.
- `web/src/core/api/`: API client and DTO types.
- `web/src/core/auth/`: auth session handling.
- `web/src/core/cache/`: browser cache/localStorage helpers.
- `web/src/features/today/`: aktiver Plan, naechste Einheit und geloggte Wochen.
- `web/src/features/workoutLogger/`: workout logging flow.
- `web/src/features/history/`: previous sessions.
- `api/`: backend service.
- `api/prisma/schema.prisma`: database schema.
- `api/prisma/seed.ts`: globaler Standard-Trainingsplan (`TrainingDay.userId = null`).
- `api/src/modules/trainingPlan/routes.ts`: erstellt pro User die private Plan-Kopie und speichert Plan-Edits accountgebunden.
- `docker-compose.yml`: local and VPS deployment setup.

## Next Implementation Steps

1. Manually test register/login and workout submission in the browser.
2. Add broader backend integration tests for auth and workout log endpoints.
3. Add frontend component tests for validation and offline behavior.
4. Configure your real VPS domain and HTTPS reverse proxy.
5. Replace the temporary JWT secret before production deployment.
