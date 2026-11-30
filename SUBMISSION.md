# AHEAD — Spend Shadow submission

- **Repository:** https://github.com/Shravyaa967/Ahead/
- **README:** https://github.com/Shravyaa967/Ahead/blob/main/README.md
- **Live app:** https://shravyaa967.github.io/Ahead/
- **Final complete demo — single screen (2:46, 1920×1080):** https://raw.githubusercontent.com/Shravyaa967/Ahead/main/demo-proper.mp4

## Flagsmith experimentation screenshots

- **Experiment results:** https://raw.githubusercontent.com/Shravyaa967/Ahead/main/docs/flagsmith/experiment-detail.png
- **Experiments list:** https://raw.githubusercontent.com/Shravyaa967/Ahead/main/docs/flagsmith/experiments-list.png
- **Metrics:** https://raw.githubusercontent.com/Shravyaa967/Ahead/main/docs/flagsmith/metrics.png
- **Feature flags:** https://raw.githubusercontent.com/Shravyaa967/Ahead/main/docs/flagsmith/feature-flags.png

The experiment **Manual vs Guided Expense Capture** is running with a 50/50 split. Results are authoritative in Flagsmith; no result figures are fabricated. The dashboard requires sign-in; no direct experiment URL was available in this working copy.

## What the final video shows

- The problem: expense forms hide what a spend does to bills already due.
- The real app: Overview, Spend Shadow, saving an expense, and the two Add-expense versions in Your experience and Sandbox.
- The real Flagsmith dashboard: the `expense_capture_flow` variations and split, both metrics, the running experiment, the results-pending state, and the `spend_shadow` release flag.
- The earlier completed experiments in the dashboard list were simulated pipeline tests, not findings. No winner, lift, percentage, or result is claimed.
- The final video is 2:46, 1920×1080 and single-screen. The narration type was not confirmed for this cleanup, so it is not described here.

## Verification

All commands were run on Windows PowerShell with `npm.cmd` on 2026-11-30.

- `npm.cmd ci` — added 153 packages; 0 vulnerabilities.
- `npm.cmd run typecheck` — PASS.
- `npm.cmd test` — 8 test files, 45 tests PASS.
- `npm.cmd run build` — PASS.
- `npm.cmd run verify` — PASS (20/20 browser checks).
- `npm.cmd run simulate -- --dry-run --users 300 --seed 1` — completed: assignments 147 control / 153 guided, goals 79 / 110, quick undos 0. Dry run only; no traffic was sent to Flagsmith.
- **Live site:** published at https://shravyaa967.github.io/Ahead/; the GitHub Pages workflow succeeded for the current `main` commit before this cleanup. It was not manually rechecked in this pass.
- **Flagsmith live request:** no new live request was made in this cleanup; dashboard access requires sign-in. The statements above come from the bundled screenshots, not a fresh API read.
- **Final demo video:** `demo-proper.mp4` verified locally as 2:46, 1920×1080, H.264/AAC and under 3 minutes.
