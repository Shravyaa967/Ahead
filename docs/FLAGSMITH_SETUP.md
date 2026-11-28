# Flagsmith configuration

Ahead is bound to a dedicated Flagsmith Cloud project. Experiment `1624` is **running** as of 2026-11-28T09:35:40Z. No result numbers are claimed.

The earlier `stillmove` Flagsmith project was deleted on explicit approval because the LUMINARY free plan allows only one project. The local `stillmove` folder was not changed.

## Binding

| Item | Value |
| --- | --- |
| Organisation | LUMINARY (`42467`) |
| Project | Ahead (`56917`) |
| Environment | Production (`121769`) |
| Client-side key | Stored in `.env.local` and `flagsmith.json`; never in a `VITE_` server variable |
| Managed warehouse | Flagsmith connection `13732`, status `created` at setup (0 events received) |
| Local CLI binding | `flagsmith.json` in the project root |

The experiment dashboard is:

```text
https://app.flagsmith.com/project/56917/environment/6rukFXuGSdMdUcuD3ArL4k/experiments/1624
```

Only the client-side environment key is used by the browser. `FLAGSMITH_SERVER_KEY` is reserved for `scripts/simulate-traffic.mjs`, is never prefixed with `VITE_`, and is not stored in this repository.

## Created resources

| Resource | ID | Configuration |
| --- | --- | --- |
| Feature flag `expense_capture_flow` | `307990` | Enabled; default value `control`; multivariate |
| Variation `guided` | `38543` | Key `guided`, value `guided`, weight `0` |
| Metric `First expense saved` | `1650` | `occurrence`, direction `up`, event `first_expense_saved` |
| Metric `Quick undo` | `1649` | `occurrence`, direction `down`, event `expense_quick_undo` |
| Experiment `Amount-first expense capture` | `1624` | Status `running`; started `2026-11-28T09:35:40Z`; rollout `enabled: true`; 100% rollout; 50% allocation to `guided`; control gets the remainder |

Attachments on the experiment:

| Metric | Expected direction |
| --- | --- |
| `First expense saved` | `increase` |
| `Quick undo` | `not_increase` |

Hypothesis:

> Amount-first guided capture with a live dated runway preview raises the share of visitors who save an expense after the form is shown from about 55% to at least 70% (+15 points) within 4 days.

The flag has exactly one keyed variation. A key is required: Flagsmith records no exposures for a variation without one. The weight is `0` because the experiment controls allocation, not a hand-entered split.

## How the app uses it

- `useExperiment('expense_capture_flow')` is called only inside `src/components/ExpenseCapture.tsx`, and only after server flags have loaded.
- `useFlags` is used only in `src/components/ExperimentLab.tsx` as a read-only diagnostic.
- Identity is `ahead_<uuid>` in `localStorage`, with an in-memory fallback. The same identity is used for flags and events.
- `first_expense_saved` is sent once per identity in `saveExpense()`. `expense_quick_undo` is sent when a delete/undo happens within five minutes.
- Product events carry names only: no amounts, categories, notes, dates, IDs, traits or values.
- `trackEvent()` is followed immediately by `flushEvents()`, with additional flushes on `pagehide` and hidden `visibilitychange`.
- On Flagsmith error or a ~2.5 second timeout, the app latches `control` without mounting the exposure hook.

## What has been verified

- `npm.cmd run verify`: 11/11 wiring assertions passed with intercepted `guided` and `control` responses.
- CLI `feature get expense_capture_flow`: confirms enabled, `control` default, one keyed `guided` variation at weight `0`.
- CLI experiment GET: confirms status `created`, exact hypothesis, both metrics and expected directions, 100% rollout and 50/50 split.
- CLI metrics GET: confirms both event names and aggregation/direction.
- CLI `evaluate` on ten check identities: deterministic split produced 6 `control` and 4 `guided`; local CLI evaluation does not send exposures.
- Warehouse connection exists before experiment creation.

These checks verify code wiring and project configuration. They do not produce experiment results.

## Still required

1. The experiment was started on explicit instruction. The flag is locked while it runs; do not end it before the decision.
2. Deploy the app so real visitors can generate exposures and events. Deployment has not been done.
3. Optionally run `npm.cmd run simulate -- --users 300 --seed 1` with `FLAGSMITH_SERVER_KEY` set locally. Simulated rates are inputs, not findings.
4. Read results from the Flagsmith experiment dashboard. Ship `guided` only if win probability is high, primary lift is positive and the guardrail is not worse. Otherwise keep `control`.

## Windows CLI note

Use `npm.cmd` on Windows PowerShell; `npm.ps1` can be blocked by execution policy. The Flagsmith CLI is invoked as `& "$env:APPDATA\npm\flagsmith.cmd" ...`.
