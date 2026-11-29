# Spend Shadow

Spend Shadow answers a practical question before you spend: **which of your recorded bills are still covered, and until when?**

It is a local-first money planner. Expenses, bills, dated income and available funds stay in this browser. A shared coverage engine turns those records into a dated ribbon, a guided expense form and a hypothetical purchase comparison called Spend Shadow. There is no account and no financial upload.

- **Repository:** <https://github.com/Shravyaa967/Ahead>
- **Released site:** <https://shravyaa967.github.io/Ahead/>
- **Final complete demo:** [watch online](https://shravyaa967.github.io/Ahead/watch.html) · [MP4](https://raw.githubusercontent.com/Shravyaa967/Ahead/main/demo-proper.mp4) · [Flagsmith results](https://raw.githubusercontent.com/Shravyaa967/Ahead/main/02-experiment-detail-results.png)

![Spend Shadow overview](docs/screenshot.png)

Verified Flagsmith dashboard: [experiments](https://raw.githubusercontent.com/Shravyaa967/Ahead/main/01-experiments-list.png) · [results](https://raw.githubusercontent.com/Shravyaa967/Ahead/main/02-experiment-detail-results.png) · [metrics](https://raw.githubusercontent.com/Shravyaa967/Ahead/main/03-metrics.png) · [flags](https://raw.githubusercontent.com/Shravyaa967/Ahead/main/04-features-list.png).

---

## Run locally

Requires Node 22.12+. On Windows PowerShell use `npm.cmd`; `npm.ps1` may be blocked by execution policy.

```bash
npm ci
npm run dev
```

Open <http://localhost:5173>. With no Flagsmith client key, the planner stays local and uses the standard expense form. Spend Shadow is hidden unless its release flag is enabled.

### Connect Flagsmith

Copy the example environment file and add only the **public client-side environment key**:

```bash
cp .env.example .env.local
```

```dotenv
VITE_FLAGSMITH_ENVIRONMENT_KEY=<client-side environment key>
```

`.env.local` is git-ignored. The client key is designed to be sent to the browser. The browser app uses no admin, server or organisation key, and none is stored in the repository. The bundled traffic simulator runs dry by default and needs no key.

---

## What it does

- Guides first-run setup with available funds and one dated bill; skipping is remembered without inventing a plan.
- Records expenses with an amount, category, date and optional note; entries can be edited, filtered and deleted.
- Records bills and dated income with weekly or monthly recurrence; bills can be marked paid so they stop counting against the runway.
- Gives a short undo window after a fresh save.
- Shows one horizontal runway ribbon across the overview, guided capture preview and Spend Shadow, so dates are comparable in every view.
- Models a hypothetical purchase without saving it, then saves it only after an explicit confirmation.
- Keeps every planner record in this browser and validates it on read.

Amounts are entered in rupees and stored as integer paise. A single engine calculates the timeline, so the overview, guided preview and shadow comparison cannot disagree. Invalid amounts show an inline message and are never stored.

### How it fits together

```text
Browser storage
    │  validated on read
    ▼
Planner state ───────► integer-paise engine ───────► dated runway ribbon
    │                           ▲                         ▲
    │                           │                         │
    └──► expense form ◄── Flagsmith treatment ─────────────┘
             │
             └──► anonymous identifier + event names ──► Flagsmith
```

Expense amounts, categories, notes, dates and balances stay on the left side of that line. Only an anonymous identifier and two event names can cross to Flagsmith.

---

## The Flagsmith experiment

The experiment is named **Manual vs Guided Expense Capture**. Its hypothesis is that putting the amount first, with a live coverage note, helps people save a first expense.

| Item | Value |
| --- | --- |
| Multivariate flag | `expense_capture_flow` |
| Values | `control`, `guided` |
| Primary metric | `first_expense_saved` |
| Guardrail | `expense_quick_undo` |
| Exposure | When the live expense sheet is displayed |
| Assignment | Once per persistent anonymous browser identity |

The two treatments are product versions, not cosmetic copy changes:

- **control:** a plain amount, category, date and note form.
- **guided:** amount first, category chips, a collapsible note, and a date-sensitive coverage sentence with the same ribbon used elsewhere.

The exposure is recorded at display time. A save sends the metric only after a real live exposure; a quick undo within five minutes sends the guardrail. Returning visitors keep their first treatment even if the rollout changes. If Flagsmith is unavailable or slow, the app latches to control without mounting the experiment hook and sends no product events.

The experiment page shows the visitor's current version and a local sandbox of both forms. The sandbox uses throwaway numbers, sends nothing and never reads or changes the saved plan. Results are read from a runtime snapshot when one is published; a missing or stale snapshot shows **Results unavailable** and no figures are invented.

The guided experience is a **bundle** of changes, so the test answers whether that whole experience helps. Results are authoritative in Flagsmith. A winner is shipped by changing the served value there only after a clear real-traffic result. See [`docs/FLAGSMITH_SETUP.md`](docs/FLAGSMITH_SETUP.md) and [`docs/EXPERIMENT_RESULT.md`](docs/EXPERIMENT_RESULT.md).

### Why this is a sound use of Flagsmith

- One flag controls one real product decision, and only one UI component mounts the live experiment hook.
- The treatment value has a stable key, so exposure is attributable and the arm survives reloads.
- The primary goal is a real saved expense; quick undo is a guardrail, not a vanity click.
- A separate boolean release flag controls the Spend Shadow surface without coupling it to the experiment.
- Event payloads carry names only, so the experiment measures behaviour without collecting financial data.
- The client never computes or declares a winner; Flagsmith remains the decision system.

---

## Privacy

- Planner data stays in `localStorage` and is validated when read back.
- A random visitor identifier is used for the experiment and is never shown in the interface.
- Event payloads carry names only, with no amounts, categories, notes, dates, values or traits.
- If browser storage is blocked, Ahead keeps values in memory and warns that changes will disappear when the tab closes.
- Corrupt saved entries are dropped instead of breaking the app.
- Spend Shadow comparisons and the sandbox are local only.

---

## Verification

```bash
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run verify
npm.cmd run check
```

`npm.cmd run check` runs the typecheck, unit/component tests, a local Playwright verification suite and a dry-run traffic simulation. `npm.cmd run verify` builds with a dummy client key and intercepts every Flagsmith response, so it never signs in, contacts Flagsmith, changes remote configuration or creates real exposures. The browser checks cover setup, exposure timing, both treatments, CRUD, paid bills, undo, Spend Shadow gating and confirmation, sandbox isolation, results states, privacy, 360 px layout, focus behaviour and console errors.

The optional traffic simulator is dry-run by default. Live traffic and result refreshes require separate, explicit intent; see `docs/FLAGSMITH_SETUP.md`.

---

## Limitations

- This is a local planner, not a bank connection or accounting system.
- Coverage only considers expenses, bills and income entered here.
- The illustrative walkthrough uses synthetic data and intercepted flags; it is not experiment evidence.
- No authoritative results are bundled with this repository. Flagsmith is the source of truth.
- The included final walkthrough is a 2:46 single-screen narrated demo with natural female voice; its product portion uses synthetic local data and intercepted flags, so it is not experiment evidence. Results are pending, and the two completed experiments in the Flagsmith list were simulated pipeline tests.

---

## Repository layout

- `src/App.tsx` — product shell, navigation, CRUD and local state
- `src/config.ts` — flag, event and storage names
- `src/types.ts` — shared domain types
- `src/lib/money.ts` — strict rupee parser and integer-paise helpers
- `src/lib/finance.ts` — authoritative coverage and shadow engine
- `src/lib/storage.ts` — validated persistence and cross-tab refresh
- `src/lib/flagsmith.ts` — one client, no default flags
- `src/lib/exposure.ts` — remembers the single live assignment
- `src/lib/events.ts` — name-only events and guarded flush
- `src/lib/useExperimentReadiness.ts` — server-ready gate with error/timeout fallback
- `src/components/ExpenseCapture.tsx` — the only live experiment surface
- `src/components/SpendShadow.tsx` — hypothetical comparison and explicit confirm flow
- `src/components/ExperimentPage.tsx` — user-facing version copy, sandbox and results
- `src/components/ResultsPanel.tsx` — runtime results states with no fabricated fallback
- `scripts/verify.mjs` — local browser verification
- `scripts/results-snapshot.mjs` — optional local transformation of an exported Flagsmith results response
- `scripts/record-demo.mjs` — reproducible walkthrough recording
- `docs/FLAGSMITH_SETUP.md` — configuration reference
- `docs/EXPERIMENT_RESULT.md` — experiment status note
- `docs/screenshot.png` — product screenshot
- `public/watch.html` — hosted narrated demo player

Private working notes and verification evidence are kept in the git-ignored `.private/` folder and are not part of the published project.

Licensed under [MIT](LICENSE).
