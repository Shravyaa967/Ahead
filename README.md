# Ahead

A local-first money planner that answers one practical question before you spend: **which recorded bills are still covered, and until when?**

Ahead keeps expenses, commitments and funds in the browser, turns them into a dated coverage view, and runs one Flagsmith Experimentation test on the expense form. There is no account and no financial upload. A random visitor identifier and two anonymous event names are sent to Flagsmith for the experiment.

**Live app:** <https://shravyaa967.github.io/Ahead/>  
**Repository:** <https://github.com/Shravyaa967/Ahead>  
**Demo video:** [`docs/demo.webm`](docs/demo.webm)  
**Experiment result:** [`docs/EXPERIMENT_RESULT.md`](docs/EXPERIMENT_RESULT.md)

---

## Run locally

Requires **Node 22.12+**. On Windows PowerShell use `npm.cmd`; `npm.ps1` may be blocked by execution policy.

```bash
npm ci
npm run dev
```

Open <http://localhost:5173>. With no environment key the app stays local, shows the standard form and does not contact Flagsmith.

### Connect Flagsmith

Copy the example environment file and add the public client-side environment key:

```bash
cp .env.example .env.local
```

```dotenv
VITE_FLAGSMITH_ENVIRONMENT_KEY=<client-side environment key>
```

`.env.local` is git-ignored. The public client key is intentionally shipped to the browser and is provided in production through the GitHub Actions secret. `flagsmith.json` only binds the CLI to the project and environment IDs; it does not contain a key. The server key is used only by the optional traffic runner, is never prefixed with `VITE_`, and is never committed.

---

## What it does

Most budgeting tools show a total after the fact. Ahead shows the consequence while an expense is being recorded: the date on which recorded bills first stop being fully covered. That dated view is part of the capture interaction, not a dashboard afterthought.

The product uses Flagsmith for one focused question: **does putting the amount first and showing the live coverage date help visitors complete the save?** A multivariate flag decides the form. Two name-only events feed the experiment metrics.

### Why it is different

- **Dated, not just totalled.** Commitments have due dates, so the coverage view ends on a real calendar date.
- **Consequence at input time.** The guided experience updates the date while the amount changes, before the expense is saved.
- **Date-aware.** Future-dated expenses do not reduce today's coverage; they count from their own date onward.
- **Private by design.** Expense details stay in `localStorage`, are validated on load, and corrupt entries are dropped instead of breaking the app.
- **Failure is a product decision.** If Flagsmith errors or takes longer than ~2.5 seconds, the app shows the standard form without mounting the exposure hook and without sending product events.
- **Stable exposure.** The form is mounted once per visitor identity, and a local exposure marker prevents a second exposure when review mode is switched back to Follow Flagsmith.
- **An honest Lab.** The Experiment Lab explains the A/B choice, the data boundary and the published result. It never prints raw visitor identifiers and never creates an exposure.
- **Safe review switch.** Standard and Guided can be inspected locally in any build. Review mode creates no exposure, sends no events and still saves normally in the browser.
- **Real app states.** Loading, fallback, storage-blocked, validation, confirmation, empty, error and success states are explicit.

---

## The experiment

**Hypothesis**

> Amount-first guided capture with a live dated runway preview raises the share of visitors who save an expense after the form is shown from about 55% to at least 70% (+15 points) within 4 days.

| Item | Value |
| --- | --- |
| Flag | `expense_capture_flow` (enabled, multivariate) |
| Control | Standard form, `control` |
| Variation | Guided form, `guided`, one keyed variation |
| Intended rollout | 100% of enrolled identities, 50/50 split |
| Exposure | Only in `src/components/ExpenseCapture.tsx`, via `useExperiment`, on the form actually shown |
| Primary metric | `First expense saved` — occurrence **up** on `first_expense_saved` |
| Guardrail | `Quick undo` — occurrence **down** on `expense_quick_undo`, `expected_direction: not_increase` |
| Identity | Stable random `ahead_<uuid>` in `localStorage`, with an in-memory fallback; never rendered in the UI |
| Experiment | `Amount-first expense capture` (`1734`) |
| Decision | Ship only if the 95% credible interval clears zero, win probability is high, lift is positive, the guardrail is not worse, there is no sample-ratio mismatch and the four-day window has elapsed |

The dashboard is at <https://app.flagsmith.com/project/56917/environment/6rukFXuGSdMdUcuD3ArL4k/experiments/1734>. Created resource IDs are in [`docs/FLAGSMITH_SETUP.md`](docs/FLAGSMITH_SETUP.md).

### What is sent to Flagsmith

Only a stable random identifier, the reserved exposure from the shown form, and two event names:

- `first_expense_saved` is sent once per identity from `saveExpense()` and only when a real exposure was recorded.
- `expense_quick_undo` is sent when an expense is deleted or undone within five minutes under the same condition.
- `trackEvent()` is followed by a guarded immediate flush; pending events also flush on `pagehide` and hidden `visibilitychange`.
- Amounts, categories, notes, dates, IDs, traits, values and all other financial data never leave the browser.

There is no cancelled-entry event. Opening the Experiment Lab uses `useFlags` only and does not create an exposure.

---

## Result

The published dashboard snapshot is **inconclusive**:

- experiment `1734` status: **Running**, with 312 enrolled simulated visitors;
- standard: 60.8% (87/143); guided: 71.6% (121/169);
- observed lift: +17.7%, with 96% chance-to-best for guided;
- 95% credible interval: **[-1.5%, 36.8%]** — it crosses zero;
- the four-day hypothesis window has not elapsed;
- all visitors were generated locally; no organic traffic is included in this snapshot.

Flagsmith’s banner called guided the leading variant, but the pre-registered decision rule was not met. **Decision: keep the standard experience. Do not claim a guided win.**

The full, dated explanation is in [`docs/EXPERIMENT_RESULT.md`](docs/EXPERIMENT_RESULT.md). The app never calculates a winner and never invents numbers.

---

## Experiment Lab

The **Experiment Lab** view turns the Flagsmith wiring into a product explanation:

- shows the visitor's current experience in plain language, without a raw identifier;
- explains the A/B choice, the hypothesis target and the two metrics;
- shows assignment → exposure → events → Flagsmith result as a four-step flow;
- publishes an honest result snapshot and links to the full write-up and dashboard;
- separates the data boundary and the decision rule, including the credible-interval requirement;
- labels local, connecting and fallback states instead of presenting them as live assignments;
- reads the flag with `useFlags` only, so opening it never records an exposure;
- offers **Start as a new visitor** behind an in-app confirmation;
- offers a **Review treatments** switch on every build: Follow Flagsmith, Standard or Guided. It creates no new exposure and sends no events; saving still works locally.

---

## Verification

```bash
npx playwright install chromium
npm run verify
```

`npm run verify` builds the production app with a dummy client key, intercepts both arms in Playwright and checks the wiring end to end. It verifies code behaviour; it does not verify Flagsmith project configuration and does not produce experiment results.

`scripts/verify.mjs` checks the build, shared identity, exactly one exposure per visitor, exposure stability across view navigation, both arms, event payload privacy, fallback event suppression, the production review switch's isolation from exposures and events, lifecycle flushes, source wiring, and that the Lab hides raw identifiers and shows the honest result. Read that file for the current assertion list.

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

`scripts/simulate-traffic.mjs` uses `@flagsmith/nodejs` and a server key for deterministic `sim_` traffic. `scripts/simulate-browser-traffic.mjs` uses the public browser SDK and a client key read from the environment or `.env.local`; it is the runner used to produce the current result snapshot because no server key was available locally. Both create identities, call `getExperimentFlag(FLAG_NAME, identity)` and send only the two event names with the identity. Both are deterministic with `--seed`. Neither prints or stores the key.

> Commands beyond `--dry-run` create real exposures and events in the configured experiment. Run them only if you intend to add traffic. Rates inside the runners are inputs, not findings. All traffic in the published snapshot was simulated locally and must be disclosed as such.

```bash
npm run simulate -- --dry-run --users 300 --seed 1
npm run simulate -- --users 300 --seed 1
npm run simulate -- --users 300 --seed 1 --aa
node scripts/simulate-browser-traffic.mjs --users 300 --seed 1 --prefix trial_1734
```

Read the result from the Flagsmith experiment dashboard, not from the runner output.

---

## Decision rule

Do not ship `guided` unless all of these hold:

1. the 95% credible interval for the difference does not cross zero;
2. win probability is high and primary lift is positive;
3. the quick-undo guardrail is not worse;
4. there is no sample-ratio mismatch;
5. both arms have enough exposures and conversions to leave the collecting-data state;
6. the full four-day hypothesis window has elapsed.

Otherwise record the result as inconclusive and keep `control`. Do not round a weak result into a win, and do not treat the local preview or traffic runner as evidence.

---

## Demo

The recorded walkthrough is at [`docs/demo.webm`](docs/demo.webm). It frames the problem, shows where Flagsmith fits and ends on the honest result snapshot.

To regenerate it:

```bash
npm run build
npm run record:demo
```

The recorder rotates real visitor identities until Flagsmith assigns `guided`, so regenerating it creates additional real exposures and events. Treat the video as a demonstration, not as experiment evidence.

---

## Deployment

`.github/workflows/deploy.yml` reuses `.github/workflows/verify.yml` and only publishes after verification passes on `main`. The Pages source is GitHub Actions, and the live site is <https://shravyaa967.github.io/Ahead/>.

The build reads the client-side key from the Actions secret `VITE_FLAGSMITH_ENVIRONMENT_KEY`. Without it, the deployed app falls back to local standard behaviour.

---

## Repository layout

- `src/App.tsx` — product shell, views, state, event calls and identity rotation
- `src/config.ts` — flag, event, metric, result-snapshot and dashboard constants
- `src/lib/flagsmith.ts` — one client, events enabled, no default flags
- `src/lib/useExperimentReadiness.ts` — server-ready gate with error/timeout latch
- `src/lib/events.ts` — name-only events, once per identity, guarded flush
- `src/lib/exposure.ts` — remembers the arm after the one live exposure
- `src/lib/storage.ts` — validated local persistence with in-memory fallback
- `src/lib/runway.ts` — local-date, date-aware coverage calculation
- `src/components/ExpenseCapture.tsx` — the only `useExperiment` call site
- `src/components/ExperimentLab.tsx` — the only `useFlags` call site and the experiment explainer
- `src/components/ConfirmDialog.tsx` — accessible in-app confirmation dialog
- `src/components/ErrorBoundary.tsx` — recovery screen for render failures
- `src/**/*.test.ts` — unit and component tests
- `scripts/verify.mjs` — Playwright wiring verification
- `scripts/simulate-traffic.mjs` — optional deterministic traffic runner
- `scripts/record-demo.mjs` — demo recorder with problem/result framing
- `.github/workflows/verify.yml` — local gate in CI
- `.github/workflows/deploy.yml` — verified Pages deployment
- `docs/FLAGSMITH_SETUP.md` — Flagsmith resources and current configuration
- `docs/EXPERIMENT_RESULT.md` — dated, honest result interpretation
- `docs/demo.webm` — recorded walkthrough

Licensed under [MIT](LICENSE).
