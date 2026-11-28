# Ahead

A local-first money planner that answers one question before you spend: **when does the money actually run out?**

Ahead keeps expenses, commitments and funds in the browser, turns them into a dated runway, and runs one Flagsmith Experimentation test on the expense form. No account, no backend, and no financial details sent to Flagsmith.

**Live app:** <https://shravyaa967.github.io/Ahead/>  
**Repository:** <https://github.com/Shravyaa967/Ahead>  
**Demo video:** [`docs/demo.webm`](docs/demo.webm)

---

## Run locally

Requires **Node 22.12+**. On Windows PowerShell use `npm.cmd`; `npm.ps1` may be blocked by execution policy.

```bash
npm ci
npm run dev
```

Open <http://localhost:5173>. With no environment key the app stays fully local, renders the control form, and does not contact Flagsmith.

### Connect Flagsmith

Copy the example environment file and add the public client-side environment key:

```bash
cp .env.example .env.local
```

```dotenv
VITE_FLAGSMITH_ENVIRONMENT_KEY=<client-side environment key>
```

`.env.local` is git-ignored. The public client-side key is also present in `flagsmith.json` and the configured dashboard URL for CLI binding. The server key is used only by the optional traffic runner, is never prefixed with `VITE_`, and is never committed. The browser and CI never see the server key.

---

## What it does

Most budgeting tools ask you to record first and understand later. Ahead inverts that. The moment you type an amount, it shows the date your remaining funds stop covering the commitments you already have. The dated runway is not a dashboard afterthought; it is part of the capture interaction itself.

The product uses Flagsmith for the one question that matters: **does showing that date while the form is being filled help visitors complete the save?** A multivariate flag decides the form, and two name-only events feed the experiment metrics.

No experiment outcomes are claimed in this repository. The dashboard is the source of truth for results.

### Why it is different

- **Dated, not just totalled.** Commitments have due dates, so the runway ends on a real calendar date rather than an abstract balance.
- **Consequence at input time.** The guided arm updates the runway live as the amount changes, before the expense is saved.
- **Date-aware.** Future-dated expenses do not reduce today's runway; they count from their own date onwards.
- **Privacy by construction.** All planner data stays in `localStorage`. Stored data is validated on load, so corrupt entries are dropped instead of breaking the app.
- **Failure is a product decision.** If Flagsmith errors or takes longer than ~2.5 seconds, the app latches `control` without mounting the experiment hook, so a slow network cannot create a false exposure.
- **Stable exposure.** The form is mounted once per visitor identity. Switching views or opening the Lab cannot create a second exposure.
- **Experimentation is inspectable.** The Experiment Lab shows the flag, arm, identity, event boundary and decision rule as a live flow, while remaining read-only.

---

## The experiment

**Hypothesis**

> Amount-first guided capture with a live dated runway preview raises the share of visitors who save an expense after the form is shown from about 55% to at least 70% (+15 points) within 4 days.

| Item | Value |
| --- | --- |
| Flag | `expense_capture_flow` (enabled, multivariate) |
| Control | `control` |
| Variation | `guided` — single keyed variation, weight `0` |
| Rollout | 100% of enrolled identities, 50/50 split |
| Exposure | Only in `src/components/ExpenseCapture.tsx`, via `useExperiment` |
| Primary metric | `First expense saved` — occurrence **up** on `first_expense_saved` |
| Guardrail | `Quick undo` — occurrence **down** on `expense_quick_undo`, `expected_direction: not_increase` |
| Identity | `ahead_<uuid>` in `localStorage`, with an in-memory fallback |
| Experiment | `Amount-first expense capture` (`1624`) |
| Decision | Ship `guided` only if win probability is high, lift is positive and the guardrail is not worse |

The dashboard is at <https://app.flagsmith.com/project/56917/environment/6rukFXuGSdMdUcuD3ArL4k/experiments/1624>. Created resource IDs are in [`docs/FLAGSMITH_SETUP.md`](docs/FLAGSMITH_SETUP.md). Check the dashboard for current status and results.

### What is sent to Flagsmith

Only event names and the visitor identifier:

- `first_expense_saved` is sent once per identity from `saveExpense()`.
- `expense_quick_undo` is sent when an expense is deleted or undone within five minutes.
- `trackEvent()` is followed by a guarded immediate flush; pending events also flush on `pagehide` and hidden `visibilitychange`.
- Amounts, categories, notes, dates, IDs, traits and all other financial data never leave the browser.

There is no cancelled-entry event. Opening the Experiment Lab uses `useFlags` only and does not create an exposure.

---

## Experiment Lab

The **Experiment Lab** view makes the Flagsmith wiring visible:

- shows the hypothesis, flag, arms, metrics and a four-step flow from assignment to result;
- separates *experiment contract*, *live observation*, *data boundary* and *decision rule*;
- labels local mode and fallback state clearly instead of presenting unobserved values as live;
- reads the flag with `useFlags` only, so opening it never records an exposure;
- offers **Start as a new visitor**, which asks for confirmation, rotates the `ahead_<uuid>` identity, clears local planner data and sent-event markers, and re-identifies the Flagsmith client;
- offers **Local preview** only without a key or in a dev build. It sends no events and records no exposure, and is absent from production builds with a key.

---

## Verification

```bash
npx playwright install chromium
npm run verify
```

`npm run verify` builds the production app with a dummy client key, intercepts both arms in Playwright, and checks the wiring end to end. It verifies code behaviour; it does not verify Flagsmith project configuration and does not produce experiment results.

`scripts/verify.mjs` checks the build, shared identity, exactly one exposure per visitor (including after view navigation), both arms, event payload privacy, the failure fallback, preview gating, lifecycle flushes and source wiring. Read that file for the current assertion list.

Run the full local gate with:

```bash
npm run check
```

Or run each part:

```bash
npm run typecheck
npm test
npm run build
npm run simulate -- --dry-run --users 300 --seed 1
```

---

## Traffic runner

`scripts/simulate-traffic.mjs` uses `@flagsmith/nodejs` and the server key to create `sim_` identities, call `getExperimentFlag(FLAG_NAME, identity)`, and send only the two event names with the identity. It is deterministic with `--seed`.

> Commands beyond `--dry-run` create real exposures and events in the configured experiment. Run them only if you intend to add traffic. Rates inside the runner are inputs, not findings.

```bash
npm run simulate -- --dry-run --users 300 --seed 1
npm run simulate -- --users 300 --seed 1
npm run simulate -- --users 300 --seed 1 --aa
```

Read the result from the Flagsmith experiment dashboard, not from the runner output.

---

## Decision rule

Do not ship `guided` unless all three hold:

1. win probability is high;
2. primary lift is positive;
3. the quick-undo guardrail is not worse.

Otherwise record the result as inconclusive and keep `control`. Do not round a weak result into a win, and do not treat the local preview or traffic runner as evidence.

---

## Demo

The recorded walkthrough is at [`docs/demo.webm`](docs/demo.webm). It contains no result numbers.

To regenerate it:

```bash
npm run build
npm run record:demo
```

The recorder rotates real visitor identities until Flagsmith assigns `guided`, so regenerating it creates additional real exposures and events. Treat the video as a demonstration, not as experiment evidence.

---

## Deployment

`.github/workflows/deploy.yml` reuses `.github/workflows/verify.yml` and only publishes after verification passes on `main`. The Pages source is GitHub Actions, and the live site is <https://shravyaa967.github.io/Ahead/>.

The build reads the client-side key from the Actions secret `VITE_FLAGSMITH_ENVIRONMENT_KEY`. Without it, the deployed app falls back to local control behaviour.

---

## Repository layout

- `src/App.tsx` — product shell, views, state, event calls and identity rotation
- `src/config.ts` — flag, event, metric, identity and dashboard constants
- `src/lib/flagsmith.ts` — one client, events enabled, no default flags
- `src/lib/useExperimentReadiness.ts` — server-ready gate with error/timeout latch
- `src/lib/events.ts` — name-only events, once per identity, guarded flush
- `src/lib/storage.ts` — validated local persistence with in-memory fallback
- `src/lib/runway.ts` — local-date, date-aware runway calculation
- `src/components/ExpenseCapture.tsx` — the only `useExperiment` call site
- `src/components/ExperimentLab.tsx` — the only `useFlags` call site and the experiment inspector
- `src/**/*.test.ts` — unit tests for runway, storage, events and identity
- `scripts/verify.mjs` — Playwright wiring verification
- `scripts/simulate-traffic.mjs` — optional deterministic traffic runner
- `scripts/record-demo.mjs` — demo recorder
- `.github/workflows/verify.yml` — local gate in CI
- `.github/workflows/deploy.yml` — verified Pages deployment
- `docs/FLAGSMITH_SETUP.md` — created Flagsmith resources and configuration
- `docs/demo.webm` — recorded walkthrough

Licensed under [MIT](LICENSE).
