# Flagsmith configuration

Ahead is bound to a dedicated Flagsmith Cloud project. Experiment `1624` was configured as running during setup; consult the dashboard below for current status and results. No result numbers are claimed in this repository.

> Snapshot of setup-time configuration. The Flagsmith dashboard is authoritative while the experiment is live.

## Binding

| Item | Value |
| --- | --- |
| Organisation | LUMINARY (`42467`) |
| Project | Ahead (`56917`) |
| Environment | Production (`121769`) |
| Client-side key | Public; supplied via `.env.local` locally and the Actions secret for Pages, and present in `flagsmith.json` and the dashboard URL for CLI binding |
| Server key | Used only by `scripts/simulate-traffic.mjs`; never prefixed with `VITE_` and never committed |
| Managed warehouse | Flagsmith connection `13732`, status `created` at setup |
| Local CLI binding | `flagsmith.json` |

Experiment dashboard:

```text
https://app.flagsmith.com/project/56917/environment/6rukFXuGSdMdUcuD3ArL4k/experiments/1624
```

## Created resources

| Resource | ID | Setup-time configuration |
| --- | --- | --- |
| Feature flag `expense_capture_flow` | `307990` | Enabled; default value `control`; multivariate |
| Variation `guided` | `38543` | Key `guided`, value `guided`, weight `0` |
| Metric `First expense saved` | `1650` | `occurrence`, direction `up`, event `first_expense_saved` |
| Metric `Quick undo` | `1649` | `occurrence`, direction `down`, event `expense_quick_undo` |
| Experiment `Amount-first expense capture` | `1624` | Running; 100% rollout; 50% allocation to `guided` |

Metric expectations on the experiment:

| Metric | Expected direction |
| --- | --- |
| `First expense saved` | `increase` |
| `Quick undo` | `not_increase` |

Hypothesis:

> Amount-first guided capture with a live dated runway preview raises the share of visitors who save an expense after the form is shown from about 55% to at least 70% (+15 points) within 4 days.

The flag has exactly one keyed variation. A key is required because Flagsmith records no exposures for a variation without one. The weight is `0` because the experiment controls allocation, not a hand-entered split.

## How the app uses Flagsmith

- `useExperiment('expense_capture_flow')` is called only inside `src/components/ExpenseCapture.tsx`, and only after server flags have loaded.
- `useFlags` is used only in `src/components/ExperimentLab.tsx` as a read-only diagnostic.
- The form is mounted once per visitor identity, so view navigation does not create a second exposure.
- Identity is `ahead_<uuid>` in `localStorage`, with an in-memory fallback. The same identity is used for flags and events.
- `first_expense_saved` is sent once per identity from `saveExpense()`.
- `expense_quick_undo` is sent on delete or undo within five minutes.
- Product events carry names only: no amounts, categories, notes, dates, IDs, traits or values.
- `trackEvent()` is followed by a guarded immediate flush, with additional flushes on `pagehide` and hidden `visibilitychange`.
- On Flagsmith error or a ~2.5 second timeout, the app latches `control` without mounting the exposure hook.

## Reproducible checks

Run `npm run verify` for the current wiring check. It builds with a dummy client key and intercepts both arms in Playwright. It does not produce experiment results.

## Setup-time checks (2026-11-28)

- CLI feature GET: confirmed enabled, `control` default, one keyed `guided` variation at weight `0`.
- CLI experiment GET: confirmed running status, exact hypothesis, both metrics and expected directions, 100% rollout and 50/50 split.
- CLI metrics GET: confirmed both event names and aggregation/direction.
- CLI `evaluate` on ten check identities: deterministic split produced 6 `control` and 4 `guided`; local CLI evaluation does not send exposures.
- The managed warehouse connection exists.
- The deployed page requested flags with the configured client key and received a valid experiment assignment.

These are setup-time observations, not experiment results.

## Decision workflow

1. Leave the configured experiment in place; the flag is locked while it runs.
2. Optionally run `npm run simulate -- --users 300 --seed 1` with `FLAGSMITH_SERVER_KEY` set locally. This creates real exposures and events; simulated rates are inputs, not findings.
3. Read results from the Flagsmith experiment dashboard.
4. Ship `guided` only if win probability is high, primary lift is positive and the quick-undo guardrail is not worse. Otherwise keep `control`.

## Windows CLI note

Use `npm.cmd` on Windows PowerShell; `npm.ps1` may be blocked by execution policy. The Flagsmith CLI is invoked as `& "$env:APPDATA\npm\flagsmith.cmd" ...`.
