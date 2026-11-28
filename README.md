# Ahead

A local-first, commitment-aware money planner. It keeps expenses, commitments and funds in the browser, shows a dated runway while you record an expense, and runs **one** Flagsmith Experimentation test on the expense capture form.

> Status: the app, wiring verification, Flagsmith configuration and demo video are complete. Experiment `1624` is **running**. The public repository is `Shravyaa967/Ahead`; Pages is configured for GitHub Actions, but the deployment build still needs the client key secret. No submission has been made and no experiment results are claimed here.

## The one experiment

**Hypothesis**

> Amount-first guided capture with a live dated runway preview raises the share of visitors who save an expense after the form is shown from about 55% to at least 70% (+15 points) within 4 days.

| Item | Value |
| --- | --- |
| Flag | `expense_capture_flow` (enabled) |
| Control | `control` |
| Variation | `guided` — single keyed variation, weight `0` |
| Exposure | Only inside `src/components/ExpenseCapture.tsx`, through `useExperiment` |
| Primary metric | `First expense saved` — occurrence **up** on `first_expense_saved` |
| Guardrail | `Quick undo` — occurrence **down** on `expense_quick_undo`, `expected_direction: not_increase` |
| Identity | `ahead_<uuid>` in `localStorage`, with an in-memory fallback |
| Decision | Ship `guided` only when win probability is high, lift is positive, and the guardrail is not worse; otherwise keep `control` |

Events carry **names only**. The app does not send amounts, categories, notes, dates, IDs, traits or any other financial data. `trackEvent()` is immediately followed by `flushEvents()`, and a pending buffer is also flushed on `pagehide` and on a hidden `visibilitychange`.

If Flagsmith errors or takes longer than ~2.5 seconds, the app latches `control` and renders it **without mounting** the experiment hook, so a failure cannot create a false exposure.

## Run locally

Requires Node 20+. Use `npm.cmd` on Windows PowerShell; `npm.ps1` can be blocked by execution policy.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open `http://localhost:5173`. With no environment key the app is fully local, shows read-only control copy, and does not contact Flagsmith.

### Configure Flagsmith

The Flagsmith Cloud project is `Ahead` (`56917`) in `LUMINARY` (`42467`), with Production environment `121769`. The client-side key is already in the git-ignored `.env.local`; `flagsmith.json` binds the CLI to the same project and environment. For a fresh checkout, copy `.env.example` to `.env.local` and set:

```dotenv
VITE_FLAGSMITH_ENVIRONMENT_KEY=<client-side environment key>
```

`FLAGSMITH_SERVER_KEY` is only for `scripts/simulate-traffic.mjs`. It is a server key, never a `VITE_` variable, and must never be committed. `.env.local` is git-ignored.

The enabled flag `expense_capture_flow` has value `control` and one keyed variation `guided` at weight `0`. Experiment `1624` is running with the primary and guardrail metrics below, a 100% rollout and a 50/50 split. It started at `2026-11-28T09:35:40Z`; the flag is locked while it runs. See [`docs/FLAGSMITH_SETUP.md`](docs/FLAGSMITH_SETUP.md) for all resource IDs and configuration.

## Experiment Lab

The **Experiment Lab** view:

- reads the flag with `useFlags` only, so opening the Lab never records an exposure;
- shows the current identity, flag value, experiment id and enrolment state;
- offers **Start as a new visitor**, which rotates the `ahead_<uuid>` identity, clears local planner data and sent-event markers, and re-identifies the Flagsmith client;
- offers a **Local preview** arm picker only when there is no key or this is a dev build. It sends no events and records no exposure. In a production build with a key it is absent.

## Verification

`npm.cmd run verify` builds the production app with a dummy client key, serves it, intercepts both Flagsmith arms in Playwright, and checks the wiring end to end. It verifies code behaviour; it does **not** verify your Flagsmith project configuration or produce experiment results.

```powershell
npm.cmd exec playwright install chromium
npm.cmd run verify
```

The 11 assertions are:

| # | Assertion |
| --- | --- |
| 01 | Production build succeeds with a dummy client key |
| 02 | Identity is `ahead_<uuid>` and is shared by flags and events |
| 03 | Exactly one `$flag_exposure` per visitor, with the correct arm and experiment id |
| 04 | Control form renders without the guided preview |
| 05 | Guided form updates a live dated runway as the amount is typed |
| 06 | `first_expense_saved` fires once per identity |
| 07 | A quick undo fires the guardrail; an undo after 5 minutes does not |
| 08 | Event payloads contain names only, never financial data or a cancelled event |
| 09 | A flag failure or timeout latches control without any exposure |
| 10 | Source wiring: exposure only in the form, read-only flag read only in the Lab, no default flags or manual exposure |
| 11 | Local preview is absent in production with a key, and lifecycle flushes are wired |

Also run:

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run simulate -- --dry-run --users 300 --seed 1
```

## Traffic runner (optional)

`scripts/simulate-traffic.mjs` uses `@flagsmith/nodejs` and the server key to create `sim_` identities, call `getExperimentFlag(FLAG_NAME, identity)`, and send only the two event names with the identity. It is deterministic with `--seed`.

```powershell
npm.cmd run simulate -- --dry-run --users 300 --seed 1
npm.cmd run simulate -- --users 300 --seed 1
npm.cmd run simulate -- --users 300 --seed 1 --aa
```

Rates inside the runner are **inputs used to generate traffic, not findings**. They are not evidence that the experiment worked. Read the result from the configured Flagsmith experiment.

## Decision rule

Do not ship `guided` unless all three hold:

1. win probability is high;
2. primary lift is positive;
3. the quick-undo guardrail is not worse.

Otherwise record the result as inconclusive and keep `control`. Do not round a weak result into a win, and do not use the local preview or traffic runner as evidence.

## Demo video

A recorded walkthrough is in [`docs/demo.webm`](docs/demo.webm). It shows the overview, a dated commitment, a live `guided` assignment from the running experiment, the dated runway changing with the amount, saving and undoing an expense, and the read-only Experiment Lab. It contains no result numbers.

To regenerate it against the live Flagsmith project:

```powershell
npm.cmd run build
npm.cmd run record:demo
```

The recorder rotates real visitor identities until Flagsmith assigns `guided`, so regenerating it creates additional real exposures and events. Treat the video as a demonstration, never as experiment evidence.

## Deployment

`.github/workflows/deploy.yml` builds `dist` on every push to `main` and publishes it with GitHub Pages. The Pages source is set to **GitHub Actions**. The build needs an Actions secret named `VITE_FLAGSMITH_ENVIRONMENT_KEY` containing the client-side environment key; without it the deployed app falls back to local control behaviour. The server key is never used in the browser or in CI.

## Hackathon readiness

[`docs/HACKATHON_CHECKLIST.md`](docs/HACKATHON_CHECKLIST.md) audits the project against the official WeMakeDevs rules, resources and Track 01 criteria. The code, README, Flagsmith resources, experiment start, public repository and demo video are done. Deployment completion, registration and submission remain pending and require user action or approval.

## Files

- `src/config.ts` — single source for flag, event, metric and identity constants
- `src/lib/flagsmith.ts` — one client, events enabled, no default flags
- `src/lib/useExperimentReadiness.ts` — server-ready gate with error/timeout latch
- `src/components/ExpenseCapture.tsx` — the only `useExperiment` call site
- `src/components/ExperimentLab.tsx` — the only `useFlags` call site
- `src/lib/events.ts` — name-only events, once per identity, immediate flush
- `scripts/verify.mjs` — Playwright wiring verification
- `scripts/simulate-traffic.mjs` — optional deterministic traffic runner
- `scripts/record-demo.mjs` — Playwright recorder for `docs/demo.webm`
- `.github/workflows/deploy.yml` — GitHub Pages deployment
- `docs/demo.webm` — recorded walkthrough
- `docs/FLAGSMITH_SETUP.md` — created resource IDs and remaining approval gates
- `docs/HACKATHON_CHECKLIST.md` — official rules/resources audit and submission readiness

Licensed under [MIT](LICENSE).
