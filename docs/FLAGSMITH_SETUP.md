# Flagsmith configuration

Ahead is bound to a dedicated Flagsmith Cloud project. This document records the
configuration only. The dashboard is authoritative for status and results.

## Binding

| Item | Value |
| --- | --- |
| Project | Ahead |
| Environment | Production |
| Client-side key | Public; supplied locally through `.env.local` and in production through the Actions secret. It is intentionally sent to the browser. |
| Server key | Used only by the optional deterministic traffic runner; never prefixed with `VITE_` and never committed. |
| Local CLI binding | `flagsmith.json` holds project and environment IDs only, not an API key. |

## Configured resources

| Resource | Configuration |
| --- | --- |
| Feature flag `expense_capture_flow` | Enabled; multivariate; control value `control`; one keyed variation `guided` |
| Metric `First expense saved` | Occurrence, increasing, event `first_expense_saved` |
| Metric `Quick undo` | Occurrence, not increasing, event `expense_quick_undo` |
| Experiment `Amount-first expense capture` | Pipeline test with simulated visitors; 50/50 split; not a delivered result |

The experiment checks whether amount-first capture with a live coverage-date
preview helps people record an expense. The flag needs a key on the variation
because Flagsmith records no exposures for a variation without one.

## How the app uses Flagsmith

- The live form resolves its experience once per browser. `useExperiment` is
  called only from `src/components/ExpenseCapture.tsx`, after server flags have
  loaded, and a stored arm prevents a second exposure on return visits.
- `useFlags` is read-only. It is used in both `ExpenseCapture.tsx` and
  `ExperimentLab.tsx` to display the already assigned arm; it never exposes.
- A stable random browser identifier ties flags, exposures and events together.
  It is never rendered in the UI.
- Saving sends `first_expense_saved` once per browser, only after a real live
  exposure. Undoing within five minutes sends `expense_quick_undo` under the
  same condition.
- Events carry names only: no amounts, categories, notes, dates, traits or
  values. Events flush on a guarded timer and on page hide.
- On Flagsmith error or a short timeout, the app shows the standard form
  without mounting the live experiment hook and sends no product events.
- The Review treatments switch changes only the local display. It creates no
  new exposure, sends no events, and returns to the stored arm when switched off.

## Reproducible checks

Run `npm run verify` for the wiring check. It builds with a dummy client key and
intercepts both arms in Playwright. It checks code behaviour; it does not verify
remote configuration or produce experiment results.

On Windows PowerShell use `npm.cmd`; `npm.ps1` may be blocked by execution
policy.

## Decision workflow

1. Treat the current run as a pipeline test, not a result.
2. Keep the flag, event names and form treatments unchanged unless explicitly approved.
3. Read results from the Flagsmith dashboard and date every snapshot.
4. Ship a change only after a clear result from real visitors: a 95% credible
   interval that does not cross zero, positive lift and no worse quick undo.
5. Never treat the local review switch or a dry-run simulator as evidence.

Private interpretation notes, screenshots and the verification table are kept
in the git-ignored `.private/` folder.
