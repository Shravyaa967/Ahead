# Flagsmith configuration

Ahead is bound to a dedicated Flagsmith Cloud project. This document records the configuration, the current dashboard state and where to read the result. The dashboard is authoritative while the experiment or rollout changes.

> Snapshot last checked 28 Nov 2026, 17:00 UTC. See [`EXPERIMENT_RESULT.md`](EXPERIMENT_RESULT.md) for the honest result interpretation.

## Binding

| Item | Value |
| --- | --- |
| Organisation | LUMINARY (`42467`) |
| Project | Ahead (`56917`) |
| Environment | Production (`121769`) |
| Client-side key | Public; supplied via `.env.local` locally and the Actions secret for Pages. It is intentionally sent to the browser. |
| Server key | Used only by `scripts/simulate-traffic.mjs`; never prefixed with `VITE_` and never committed. |
| Managed warehouse | Flagsmith connection `13732`, status `created` at setup |
| Local CLI binding | `flagsmith.json` — project and environment IDs only, not an API key |

Experiment dashboard:

```text
https://app.flagsmith.com/project/56917/environment/6rukFXuGSdMdUcuD3ArL4k/experiments/1734
```

## Configured resources

| Resource | ID | Configuration |
| --- | --- | --- |
| Feature flag `expense_capture_flow` | `307990` | Enabled; multivariate; control value `control` |
| Variation `guided` | `38543` | Key `guided`, value `guided`; setup weight `0` |
| Metric `First expense saved` | `1650` | `occurrence`, direction `up`, event `first_expense_saved` |
| Metric `Quick undo` | `1649` | `occurrence`, direction `down`, event `expense_quick_undo` |
| Experiment `Amount-first expense capture` | `1734` | Running, 100% rollout, 50/50 split; started 28 Nov 2026 16:48 UTC. Supersedes completed experiment `1624`. |

Metric expectations on the experiment:

| Metric | Expected direction |
| --- | --- |
| `First expense saved` | `increase` |
| `Quick undo` | `not_increase` |

Hypothesis:

> Amount-first guided capture with a live dated runway preview raises the share of visitors who save an expense after the form is shown from about 55% to at least 70% (+15 points) within 4 days.

A key is required on the variation because Flagsmith records no exposures for a variation without one. At setup, the experiment controlled allocation rather than a hand-entered split.

## Current state checks

The dashboard showed:

- experiment status **Running**;
- started 28 Nov 2026, 16:48 UTC;
- 312 users enrolled from locally generated simulated traffic;
- control 143 exposures / 87 conversions / 60.8%;
- guided 169 exposures / 121 conversions / 71.6%;
- lift +17.7%, chance-to-best 96% guided;
- 95% credible interval [-1.5%, 36.8%], crossing zero;
- guardrail counts 5/169 guided and 4/143 control, with no inference computed;
- no sample-ratio-mismatch p-value computed and analysis not final.

The dashboard called guided the leading variant, but the pre-registered decision rule was not met: the credible interval crosses zero and the four-day window has not elapsed. The result is **inconclusive**; see [`EXPERIMENT_RESULT.md`](EXPERIMENT_RESULT.md).

The earlier experiment `1624` was completed with two enrolled visitors and no computed statistics. It is retained in the project history but is not the source of the published numbers.

## How the app uses Flagsmith

- `useExperiment('expense_capture_flow')` is called only inside `src/components/ExpenseCapture.tsx`, and only after server flags have loaded.
- `useFlags` is used only in `src/components/ExperimentLab.tsx` as a read-only diagnostic; it never creates an exposure.
- The form is mounted once per visitor identity, and a local exposure marker reuses the recorded arm after a review switch, so navigation or toggling review mode does not create a second exposure.
- Identity is a stable random `ahead_<uuid>` value in `localStorage`, with an in-memory fallback. It is never rendered in the app UI.
- The same identity is used for flags, exposures and product events.
- `first_expense_saved` is sent once per identity from `saveExpense()` only when a real exposure was recorded.
- `expense_quick_undo` is sent on delete or undo within five minutes under the same condition.
- Product events carry names only: no amounts, categories, notes, dates, IDs, traits or values.
- `trackEvent()` is followed by a guarded immediate flush, with additional flushes on `pagehide` and hidden `visibilitychange`.
- On Flagsmith error or a ~2.5 second timeout, the app latches the standard experience without mounting the exposure hook and sends no product events.
- The **Review treatments** switch defaults to Follow Flagsmith. Choosing Standard or Guided locally unmounts the exposure hook and suppresses product events; it is a visual check, not a traffic source.

## Reproducible checks

Run `npm run verify` for the current wiring check. It builds with a dummy client key and intercepts both arms in Playwright. It checks code behaviour; it does not produce experiment results and does not verify remote configuration.

## Setup-time checks (2026-11-28)

- CLI feature GET confirmed enabled, `control` default and one keyed `guided` variation.
- CLI experiment GET confirmed the exact hypothesis, both metrics and expected directions, and the original 100% rollout / 50/50 split.
- CLI metrics GET confirmed both event names and aggregation/direction.
- CLI `evaluate` on ten check identities produced a deterministic split; local CLI evaluation does not send exposures.
- The managed warehouse connection exists.
- The deployed page requested flags with the configured client key and received a valid experiment assignment.

These are configuration checks, not experiment results.

## Decision workflow

1. Do not treat the current leading variant as a win; the result is inconclusive.
2. Keep experiment `1734` running for the full stated window, or create a new run only with explicit approval. Keep the flag and event contract unchanged.
3. `npm run simulate -- --users 300 --seed 1` requires `FLAGSMITH_SERVER_KEY`; `node scripts/simulate-browser-traffic.mjs --users 300 --seed 1 --prefix trial_1734` uses the public client key. Both create real exposures and events, so run them only when adding traffic is intended. Simulated rates are inputs, not findings.
4. Read results from the Flagsmith experiment dashboard and date every snapshot.
5. Ship guided only if the credible interval clears zero, win probability is high, primary lift is positive, the guardrail is not worse, there is no sample-ratio mismatch and the four-day window has elapsed. Otherwise keep the standard experience.

## Windows CLI note

Use `npm.cmd` on Windows PowerShell; `npm.ps1` may be blocked by execution policy. The Flagsmith CLI is invoked as `& "$env:APPDATA\npm\flagsmith.cmd" ...`.
