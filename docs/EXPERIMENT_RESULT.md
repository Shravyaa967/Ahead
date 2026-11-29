# Experiment status

The app contains one Flagsmith experiment, **Manual vs Guided Expense Capture**. It compares a standard expense form with an amount-first form that shows a live, dated coverage note. The primary metric is `first_expense_saved`; `expense_quick_undo` is the guardrail.

## Current evidence

No authoritative experiment results are bundled with this repository. No exposure counts, conversion counts, lift, probability, credible interval or dashboard URL are asserted here.

The results view reads `experiment-results.json` at runtime. If the file is absent, invalid or older than 24 hours, it shows **Results unavailable**. That state is deliberate: the app does not estimate or backfill results.

Flagsmith is the source of truth. Open the experiment in the Flagsmith dashboard for current status and results. A simulated run only verifies that assignment, exposure, events and reporting work together; it is not a product finding.

## Shipping rule

The standard experience remains unless a real-traffic run gives a clear result in Flagsmith:

- at least 50 identities per arm and at least five conversions per arm;
- no sample ratio mismatch;
- more than 95% chance that the guided bundle beats control;
- a 95% credible interval clear of zero;
- no guardrail regression.

Only after such a result is the winning experience shipped by changing the served value in Flagsmith. The app never chooses a winner itself.

Private interpretation notes and verification evidence are kept in the git-ignored `.private/` folder in the working repository.
