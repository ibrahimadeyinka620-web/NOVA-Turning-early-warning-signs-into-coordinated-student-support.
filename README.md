# NOVA — Early Student Support & Multi-Agent Intervention

NOVA helps schools notice attendance and academic shifts early, coordinate respectful simulated parent outreach, and track teacher follow-up workflows. It layers a focused multi-agent workflow (3 specialized AI agents + 1 workflow orchestrator) directly on top of NOVA's transparent statistical early-warning engine.

## Architecture

- **Frontend (`src/`)**: React 19 + Vite + TypeScript + Tailwind CSS.
  - Preserves all core views: Overview Dashboard, Student Records, Early Warnings, Teacher Support List, CSV Import, Parent Communication Simulator, and the **Agent Workflow** workspace (`src/components/AgentWorkflowView.tsx`).
  - Browser code calls server endpoints via `src/utils/agentApi.ts` and never imports `@google/genai` or exposes API keys.
  - State persists locally in `localStorage` under the existing schema and optionally syncs to Supabase (`nova_demo_state`) when configured. The `agentWorkflows` map is stored as an optional backward-compatible field alongside existing keys.
- **Statistical Early-Warning Engine (`src/utils/warningEngine.ts`)**:
  - Remains the deterministic source of attendance, grade-drop, and missing-assignment signals.
- **Workflow Orchestrator & Pure State Helpers (`src/utils/agentWorkflow.ts`)**:
  - Coordinates milestones: Signal Detected → Teacher Brief → Teacher Approval Gate → Simulated Caregiver Reply & Meeting Preference → Student Plan → Meeting Confirmation & Follow-Up Tracking.
  - Enforces teacher approval before unlocking simulated parent engagement.
  - Tracks separate teacher review/approval controls (with a demo **Reviewing Teacher Name** label) for parent outreach, the student support-plan draft, and the parent-response summary draft.
  - Filters out sensitive caregiver reasons (`'2'`, `'6'`, `'7'`) and raw parent notes before invoking the Student Support Agent.
- **Backend Server (`server.ts` & `server/agents/orchestrator.ts`)**:
  - Express server mounting Vite middleware in development and serving `dist/` in production.
  - Runs the 3 specialized AI agents server-side using `@google/genai` (`ai.interactions.create` with `store: false`):
    1. **Teacher Support Agent** — educator briefing, classroom actions, and outreach draft.
    2. **Student Support Agent** — privacy-filtered 1:1 check-in script, supports, and 2-week goal.
    3. **Parent Partnership Agent** — warm simulated outreach drafting and caregiver reply synthesis.
  - Endpoints:
    - `GET /api/agents/status` — reports server configuration status, active model, agent list, and simulated-only flag.
    - `POST /api/agents/run` — validates input bounds and runs the requested specialized agent server-side. Returns explicit HTTP `503` (`GEMINI_KEY_MISSING`) when `GEMINI_API_KEY` is not set instead of fabricating AI output.

## Environment Variables

Copy `.env.example` to `.env` for local runs (never commit real secrets or expose `GEMINI_API_KEY` to the client):

```env
# Required for live server-side Gemini agent runs
GEMINI_API_KEY="MY_GEMINI_API_KEY"

# Optional hosting URL
APP_URL="MY_APP_URL"

# Optional Supabase public demo sync (publishable/anon key only; never service-role)
VITE_SUPABASE_URL=
VITE_SUPABASE_PUBLISHABLE_KEY=
```

When `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` are omitted, NOVA automatically falls back to browser `localStorage`. When `GEMINI_API_KEY` is omitted, manual workflow controls (teacher approvals, simulated parent replies, meeting confirmation, and follow-up tracking) remain usable while AI generation buttons return an explicit configuration error.

## Scripts

```bash
npm run dev      # Start Express + Vite dev server on port 3000 (tsx server.ts)
npm run build    # Build production frontend bundle to dist/ (vite build)
npm start        # Run production Express server (node server.ts)
npm run lint     # TypeScript type-check (tsc --noEmit)
npm run preview  # Preview built static assets (vite preview)
npm run clean    # Remove dist/ and compiled server artifacts
```

## Running Unit Tests

```bash
npx --yes tsx --test \
  src/utils/warningEngine.test.ts \
  src/utils/csvParser.test.ts \
  src/utils/remotePersistence.test.ts \
  src/utils/agentWorkflow.test.ts \
  src/components/TrendChart.test.ts \
  src/components/EarlyWarningsView.test.ts \
  src/components/Stage4CWorkflow.test.ts \
  server/agents/orchestrator.test.ts
```

## Demo Scope & Limitations

- **Fictional data only**: Sample students, scores, and attendance histories are synthetic fixtures for demonstration.
- **Simulated parent communication & meetings**: No real SMS, email, or phone calls are sent; meeting scheduling is recorded only within the demo workspace.
- **Login-free demo controls**: The application intentionally has no authentication for judging. The **Reviewing Teacher Name (Demo)** field records a reviewer label on approvals and audit events, and the **Assigned Teacher / General Staff (Masked)** switcher simulates role-based masking—neither provides real authentication or tenant isolation.
- **Single-workspace persistence**: Supabase demo sync uses a single shared JSONB row (`supabase/migrations/001_nova_demo_state.sql`).
