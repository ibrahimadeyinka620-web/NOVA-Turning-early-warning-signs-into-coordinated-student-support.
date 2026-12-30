# NOVA implementation notes

## Added in this update

- Added `server/agentApi.mjs` with a central orchestrator helper and four Gemini-backed task routes:
  - teacher evidence briefing
  - student support-plan draft (teacher approval required)
  - parent communication draft (teacher approval required)
  - parent-response summary (teacher approval required)
- Added local API + Vite development startup in `server/dev.mjs` and production static/API server in `server/index.mjs`.
- Added `/api` proxy configuration to Vite.
- Added `NOVA Coordination` screen showing the three agent workflows, explicit review/approval steps, simulated parent interactions, simulated meeting selection/confirmation, follow-up tracking and event history.
- Added backward-compatible `workflowCases` persistence to the existing NOVA state model.
- Added storage migration tests and API guard/configuration tests.
- Updated the README and `.env.example`.

## Important limitations

- This is a hackathon demonstration prototype. Use fictional student and parent data only.
- Parent communication is simulated. No SMS, email or calls are sent.
- Meeting availability and confirmation are simulated. No calendar is connected.
- Teacher name/approval controls are demonstration controls, not secure authentication or verified role-based access.
- The app does not implement production school-level tenant isolation or protection for real child data.
- Gemini API calls require a server-side `GEMINI_API_KEY`. AI Studio may provide this through its Settings > Secrets configuration; local development uses `.env.local` or `.env`.

## Verification status in the editing environment

- Node syntax checks passed for all three server modules.
- TypeScript/TSX syntax transpilation passed for the changed frontend and state files.
- Full dependency installation could not be completed in the editing environment because the package-registry request timed out. Consequently, the full Vite production build and automated test suite have not been run here.
- Install dependencies and verify on the target machine or in Google AI Studio before treating the build as complete.
