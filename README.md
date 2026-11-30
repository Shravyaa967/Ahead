# Spend Shadow

Spend Shadow shows which listed bills are still covered and the first date that changes. Ahead is a local-first money planner: expenses, bills, dated income and available funds stay in this browser. It uses one dated engine for the overview, the expense form and a hypothetical purchase comparison.

- **Repository:** <https://github.com/Shravyaa967/Ahead>
- **Live app:** <https://shravyaa967.github.io/Ahead/>
- **Demo:** [watch online](https://shravyaa967.github.io/Ahead/watch.html) · [MP4](https://raw.githubusercontent.com/Shravyaa967/Ahead/main/demo-proper.mp4)

![Spend Shadow overview](docs/screenshot.png)

## Flagsmith

[Flagsmith](https://www.flagsmith.com) · [Experimentation docs](https://docs.flagsmith.com/experimentation)

**Experiment dashboard:** [(sign-in required)](https://app.flagsmith.com/project/56917/environment/121769/experiments/) — no direct experiment URL was available in this working copy. To find the exact experiment, run `flagsmith login`, then list experiments with `flagsmith api api/v1/environments/6rukFXuGSdMdUcuD3ArL4k/experiments/` and choose the running experiment named **Manual vs Guided Expense Capture**.

![Experiments list](docs/flagsmith/experiments-list.png)

![Experiment detail](docs/flagsmith/experiment-detail.png)

![Metrics](docs/flagsmith/metrics.png)

![Feature flags](docs/flagsmith/feature-flags.png)

Experiment running; results pending. The two completed experiments in the list were simulated pipeline tests, not findings.

## Run locally

Requires Node 22.12+. On Windows PowerShell use `npm.cmd`; `npm.ps1` may be blocked by execution policy.

```bash
npm ci
npm run dev
```

Open <http://localhost:5173>. With no Flagsmith client key, the planner stays local and uses the standard expense form. Spend Shadow is hidden unless its release flag is enabled.

Copy the example environment file and add only the **public client-side environment key**:

```bash
cp .env.example .env.local
```

```dotenv
VITE_FLAGSMITH_ENVIRONMENT_KEY=<client-side environment key>
```

`.env.local` is git-ignored. The browser app uses no admin, server or organisation key, and none is stored in the repository. The bundled traffic simulator runs dry by default and needs no key.

## How the experiment works

The experiment is **Manual vs Guided Expense Capture**. A multivariate flag, `expense_capture_flow`, serves `control` or `guided`. The `control` form is plain: amount, category, date and note. The `guided` form puts the amount first, uses category chips, collapses the note and shows a live coverage sentence on the same ribbon used elsewhere.

Exposure is recorded only when the live expense sheet displays and the flags are ready. A save sends `first_expense_saved` only after that exposure. A quick undo within five minutes sends `expense_quick_undo` as a guardrail.

On a return visit, the stored arm is a fallback until the current flag value is available. When connected, the visitor follows the current served value and no second exposure is recorded. If the stored arm is present while disconnected, it remains the fallback. A first-time visitor with no stored arm gets control if Flagsmith is unavailable or slow, without mounting the experiment hook.

The **Your experience** page shows the current version and a sandbox of both forms. The sandbox uses throwaway numbers, sends nothing and never reads or changes the saved plan. A separate boolean release flag, `spend_shadow`, gates the Spend Shadow page.

Results are authoritative in Flagsmith. This repository bundles no result figures; the app shows **Results unavailable** when no fresh runtime snapshot exists. See [`docs/FLAGSMITH_SETUP.md`](docs/FLAGSMITH_SETUP.md) and [`docs/EXPERIMENT_RESULT.md`](docs/EXPERIMENT_RESULT.md).

## Privacy

Planner data stays in this browser and is validated when read back. Only an anonymous random ID, the served version and two event names are sent to Flagsmith. Never amounts, categories, notes, dates, values or traits. Spend Shadow comparisons and the sandbox are local only.

## Limitations

- This is a local planner, not a bank connection or accounting system.
- Coverage only considers expenses, bills and income entered here.
- The demo's app portion uses synthetic data and intercepted flags; its Flagsmith portion is the real dashboard. It is not experiment evidence.
- No authoritative results are bundled with this repository. Flagsmith is the source of truth.
- The guided version is a bundle of changes, so the test measures that whole experience, not one small tweak.

Licensed under [MIT](LICENSE).
