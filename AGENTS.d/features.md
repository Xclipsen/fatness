# Feature Notes

## Auth And Onboarding

- API auth routes: `api/src/modules/auth/routes.ts`.
- Frontend auth page: `web/src/features/auth/AuthPage.tsx`.
- Frontend onboarding page: `web/src/features/onboarding/OnboardingPage.tsx`.
- Onboarding plan generation: `api/src/modules/trainingPlan/onboardingPlan.ts`.
- Session helpers: `web/src/core/auth/session.ts`.
- Route guards and navigation: `web/src/App.tsx`.

## Training Plans

- API routes: `api/src/modules/trainingPlan/routes.ts`.
- Frontend page: `web/src/features/plan/PlanPage.tsx`.
- Shared frontend types: `web/src/core/models/types.ts`.
- Keep plan/day/exercise response shapes aligned between Prisma includes, API serializers, and frontend types.

## Gyms

- API routes: `api/src/modules/gyms/routes.ts`.
- Helpers: `api/src/modules/gyms/helper.ts`.
- Active gym is `User.activeGymId`.
- Set presets are gym-specific through `ExerciseSetPreset`.
- Preserve the default `Standard` gym behavior for new users unless changing it explicitly.

## Active Workouts And Logs

- Active workout API: `api/src/modules/activeWorkout/routes.ts`.
- Workout log API: `api/src/modules/workoutLogs/routes.ts`.
- Frontend logger: `web/src/features/workoutLogger/WorkoutLoggerPage.tsx`.
- History page: `web/src/features/history/HistoryPage.tsx`.
- `ActiveWorkout` stores draft and rest timer JSON; keep frontend types and API validation aligned.

## Progression

- Pure logic: `api/src/modules/progression/progression.ts`.
- Tests: `api/tests/progression.test.ts`.
- Update tests before or with rule changes.

## Admin

- API routes: `api/src/modules/admin/routes.ts`.
- Frontend page: `web/src/features/admin/AdminPage.tsx`.
- Admin protection uses `adminRequired`.

## API Client And Cache

- API wrapper and helpers: `web/src/core/api/client.ts`.
- Cache helpers: `web/src/core/cache/cache.ts`.
- Add API helper functions in `client.ts` before wiring pages directly to `fetch`.

## UI Conventions

- User-facing labels are mostly German. Preserve that style unless asked otherwise.
- Use `lucide-react` for icons.
- Keep mobile layouts stable around the bottom nav, active workout bar, and form inputs.
