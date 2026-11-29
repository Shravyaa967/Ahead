# Ahead

Ahead answers one practical question before you spend: **which recorded bills are still covered, and until when?**

It keeps expenses, commitments and available funds in your browser. As you enter an expense, Ahead can show the date when recorded bills first stop being fully covered. There is no account and no financial upload.

**Live app:** <https://shravyaa967.github.io/Ahead/>  
**Repository:** <https://github.com/Shravyaa967/Ahead>  
**Walkthrough:** [`docs/demo.webm`](docs/demo.webm)

![Ahead overview](docs/screenshot.png)

---

## Run locally

Requires Node 22.12+. On Windows PowerShell use `npm.cmd`; `npm.ps1` may be blocked by execution policy.

```bash
npm ci
npm run dev
```

Open <http://localhost:5173>. Without a Flagsmith key, Ahead stays local and shows the standard form.

### Connect Flagsmith

Copy the example environment file and add the public client-side environment key:

```bash
cp .env.example .env.local
```

```dotenv
VITE_FLAGSMITH_ENVIRONMENT_KEY=<client-side environment key>
```

`.env.local` is git-ignored. The public client key is safe to ship to the browser. A server key is never used in the client and is never committed.

---

## What it does

- Records expenses with an amount, category, date and optional note.
- Records commitments with a name, amount and due date.
- Shows a dated coverage view instead of only a running total.
- Updates the coverage date while an amount is typed in the guided form.
- Counts future expenses from their own date, not from today.
- Keeps every planner entry in this browser only.

Amounts are entered in rupees and stored as whole paise, so totals do not drift from binary floating-point math. Invalid amounts show an inline message and are not saved.

### How it fits together

```text
Browser storage
    │  validated on read
    ▼
Planner state ───────► Runway engine ───────► Dated coverage view
    │                                             ▲
    │                                             │
    └──► Expense form ◄── Flagsmith chooses ──────┘
             │
             └──► identity + anonymous event names ──► Flagsmith
```

Expense amounts, categories, notes and dates stay on the left side of that line. Only the identifier and event names cross to Flagsmith.

---

## How Flagsmith fits in

Ahead uses Flagsmith to choose between two expense forms: a standard form and a guided form that puts the amount first. The choice is made once per browser, when the expense form is shown. Opening the Experiment Lab only reads that choice; it does not create one.

The single choice is tied to a random browser identifier. That identifier also carries the two anonymous event names: one for the first saved expense and one for a quick undo. Event payloads contain only those names, with no amounts, categories, notes, dates or traits. Events are flushed when the page is hidden or finished saving. Amounts and planner records never leave the browser.

The current experiment is a pipeline test with simulated visitors. It checks that assignment, exposure, event delivery and reporting work together. It is not a result, and the standard experience stays unless a later run with real visitors gives a clear answer in Flagsmith. If a real run does give a clear answer, the winning form is shipped by changing the served value in Flagsmith; returning visitors then see that form without a second exposure. Ahead never chooses a winner by itself.

The Lab also offers a local review switch. It shows either form without creating another assignment or sending events, and saving still works normally in that browser.

---

## Privacy

- Planner data stays in `localStorage` and is validated when read back.
- A random visitor identifier is used for the experiment and is never shown in the interface.
- Event payloads carry names only, with no financial fields or traits.
- If browser storage is blocked, Ahead keeps values in memory and warns that changes will disappear when the tab closes.
- Corrupt saved entries are dropped instead of breaking the app.

---

## Verification

```bash
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run verify
```

`npm.cmd run verify` builds the app with a dummy client key and checks both arms in a local browser. It covers assignment, exposure, event privacy, fallback behaviour, the review switch and the money rules. It does not create real Flagsmith traffic.

For the full local gate:

```bash
npm.cmd run check
```

The optional traffic runners are dry-run only by default. Live runs create real exposures and events and should be used only with explicit intent.

---

## Limitations

- This is a local planner, not a bank connection or accounting system.
- The coverage date only considers expenses and commitments entered here.
- The current experiment is a pipeline test, not evidence of a product win.
- The dashboard is authoritative for experiment status; Ahead never calculates a winner.
- The included walkthrough is a short screen recording. A narrated version will replace it when available.

---

## Repository layout

- `src/App.tsx` — product shell, views and local state
- `src/config.ts` — flag, event and storage names
- `src/lib/money.ts` — shared strict rupee parser and integer-paise helpers
- `src/lib/runway.ts` — dated coverage calculation
- `src/lib/storage.ts` — validated local persistence
- `src/lib/flagsmith.ts` — one client, no default flags
- `src/lib/exposure.ts` — remembers the single live assignment
- `src/lib/events.ts` — name-only events and guarded flush
- `src/lib/useExperimentReadiness.ts` — server-ready gate with error/timeout fallback
- `src/components/ExpenseCapture.tsx` — the only live experiment surface
- `src/components/ExperimentLab.tsx` — read-only explanation and review switch
- `scripts/verify.mjs` — local browser verification
- `docs/FLAGSMITH_SETUP.md` — configuration reference
- `docs/EXPERIMENT_RESULT.md` — experiment status note
- `docs/screenshot.png` — product screenshot

Private working notes and verification evidence are kept in the git-ignored `.private/` folder and are not part of the published project.

Licensed under [MIT](LICENSE).
