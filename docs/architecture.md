# OctoFit Tracker architecture

OctoFit Tracker is a three-tier application for a school fitness program. The starter code includes API contracts and intentionally incomplete implementation points so you can use GitHub Copilot agent mode in a test-driven loop.

![Three-tier OctoFit architecture](../.github/images/octofit-architecture.svg)

## Tier boundaries

- **Presentation tier**: React 19, Vite, React Router, Bootstrap, and a shared API client in `octofit-tracker/frontend/src`.
- **Logic tier**: Express and TypeScript routes/services in `octofit-tracker/backend/src` expose `/api/*` behavior on port `8000`.
- **Data tier**: Mongoose models and seed data in `octofit-tracker/backend/src/models` and `src/scripts/seed.ts` persist to MongoDB on port `27017`.

## Ports and environment rules

- MongoDB: `27017`
- Express API: `8000`
- Vite frontend: `5173`
- The browser calls relative `/api` paths. Vite proxies them to `http://localhost:8000`, so the unauthenticated API port stays private in Codespaces. `VITE_API_BASE_URL` can override the base URL.

## API contract

| Capability | Method and path | Expected behavior |
| --- | --- | --- |
| Activity tracking | `GET /api/activities`, `POST /api/activities` | List and create valid activity records. POST accepts `userId`, `teamId`, `type`, and `minutes`; `userId` and `teamId` must be well-formed IDs for an existing user and team; otherwise respond with a deliberate 4xx (never a 500 from a cast error). A created activity stores the submitted `user`, `team`, `type`, and `minutes` plus computed `points` and `occurredAt`. |
| Teams | `GET /api/teams`, `POST /api/teams` | List and create teams with members. Created and listed teams keep the submitted `name` and `mascot`. Reject a team without a name with `400`. |
| Leaderboard | `GET /api/leaderboard` | Return teams ordered by the sum of their activity points, highest first. Each entry has `teamName`, `totalPoints`, and a 1-based `rank`. |
| Workout suggestions | `GET /api/workouts/suggestions/:userEmail` | Recommend workouts from recent activity patterns for the matching seeded user's email address. The first suggestion's `focus` matches that user's goal or recent activity, with a `reason` explaining why. An email with no matching user returns a deliberate 4xx (for example, `404`). |

## Implementation decisions

- Presentation tier decision: Keep API calls in the shared frontend client and rendering/state in the capability components. Use relative `/api` paths, and expose loading, success, empty, and accessible error states on each route.
- Logic tier decision: Keep Express routes thin; put request validation and capability behavior in the service layer. Return deliberate 4xx responses for invalid input or missing users rather than leaking database cast errors or returning placeholder data.
- Data tier decision: Use Mongoose schemas to enforce required fields and relationships. Seed representative users, teams, activities, and workouts using stable keys and upserts so reruns are idempotent and preserve unrelated records.
- Activity tracking approach: Validate the request fields and well-formed IDs, confirm the referenced user and team exist, then persist their references, type, minutes, computed points (one point per minute), and creation time.
- Team management approach: Require a name, preserve the submitted name and mascot, and use an empty members array when none is supplied. List the stored team data without dropping member references.
- Leaderboard approach: Sum activity points by team, order teams by total descending, and return each team name, total, and 1-based rank.
- Workout suggestions approach: Find the user by email, consider their goal and recent activity when ordering matching workout suggestions, and include a brief reason for the leading suggestion. Return a 4xx when no user matches.

## Test plan

- Run the data contract first: `npm run test:data --prefix octofit-tracker/backend`. Model-validation failures indicate missing schema invariants; seed failures indicate missing fixtures, broken relationships, destructive behavior, or a non-idempotent seed.
- Then run the API contract: `npm run test:api --prefix octofit-tracker/backend`. Failures identify endpoint behavior or response-shape issues, including validation/status codes, leaderboard totals/order, and recommendation matching.
- Then run the frontend contract: `npm test --prefix octofit-tracker/frontend`. Failures identify UI/API integration issues, including rendering, user-specific requests, loading, empty, and accessible error states.
- Check backend types: `npm run build --prefix octofit-tracker/backend`. A failure indicates a TypeScript or backend build issue.
- Check frontend types and production bundle: `npm run build --prefix octofit-tracker/frontend`. A failure indicates a TypeScript or Vite build issue.

Baseline run: data tests had 4 failures and 1 pass; the schema validation contracts failed while the seed/idempotency test passed. API tests had 4 failures: activity/team validation returned `501` instead of `400`, the leaderboard was empty, and the first workout suggestion did not match the user's activity. Frontend tests had 15 failures across data rendering, the user-specific workout request, and route loading/empty/error states. Both backend and frontend builds passed.
