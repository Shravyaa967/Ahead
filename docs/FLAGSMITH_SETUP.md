# Flagsmith configuration

This app is designed for one Flagsmith experiment and one separate release flag. The dashboard is authoritative for current configuration, status and results; this file records the intended setup and how the client uses it. It does not claim that remote changes have already been made.

## Intended configuration

| Resource | Intended value |
| --- | --- |
| Environment | The project's production environment, bound locally with `flagsmith.json` |
| Client-side key | Public; supplied through `.env.local` locally and the deployment secret in CI. It is intentionally sent to the browser. |
| Admin / master / organisation key | Not used by the browser client and never committed; the bundled simulator is dry-run by default |
| Multivariate flag | `expense_capture_flow` |
| Control value | `control` (the flag's own value) |
| Treatment variation | `guided`, with a variation key |
| Primary metric | `first_expense_saved`, occurrence, increasing |
| Guardrail metric | `expense_quick_undo`, occurrence, watched as a safety signal |
| Release flag | `spend_shadow`, boolean; when missing or disabled the feature is hidden |
| Experiment | Manual vs Guided Expense Capture |

The `guided` variation must have a key. Flagsmith records no exposure for a variation without one. Event names are case-sensitive and must match the metric definitions exactly.

## How the app uses Flagsmith

- One client instance is created with `enableEvents: true` and a persistent anonymous identity.
- `useExperiment(FLAG_NAME)` is called only from `src/components/ExpenseCapture.tsx`, at the moment the live expense sheet is displayed. That is the only live exposure surface.
- `useFlags` is read-only. It reads the already served treatment and the release flag for display and gating; it never creates an exposure.
- The first displayed arm is remembered for the identity. Returning visitors follow later rollout changes without a second exposure.
- A save sends `first_expense_saved` only once, and only after a real live exposure. A quick undo within five minutes sends `expense_quick_undo` under the same condition.
- Events carry names only: no amounts, categories, notes, dates, values, traits or financial identifiers.
- Events are flushed when the page is hidden or saved, through a guarded helper that ignores rejected flushes.
- On server error or a short timeout, the app latches to control without mounting the live experiment hook and sends no product events.
- The sandbox on the experiment page uses pure local forms with throwaway data. It never evaluates the experiment flag and sends nothing.

## Applying or inspecting remote configuration

Use Flagsmith CLI v2 or later. Sign in yourself with `flagsmith login`; this repository never stores your credentials. Before changing anything, verify the CLI version, project, environment and that the environment has a warehouse connection. Existing resources must be inspected before creation so nothing is duplicated or overwritten.

The intended resource changes are:

1. Create or confirm the keyed multivariate flag `expense_capture_flow` with control value `control` and keyed variation `guided`.
2. Create or confirm the occurrence metrics for `first_expense_saved` and `expense_quick_undo`.
3. Create or confirm the experiment named Manual vs Guided Expense Capture with a 50/50 rollout, the multivariate flag above and the primary metric above.
4. Create or confirm the boolean release flag `spend_shadow`.
5. Start the experiment only after the plan has been reviewed and explicitly approved.

Do not use an MCP server to start the experiment; it cannot do so. Do not send simulated traffic or refresh results without explicit approval. Results refresh is limited to once every five minutes.

## Results snapshot

The app does not call the management API. If an authorised person exports the results response, `npm.cmd run results:snapshot -- --input <export.json>` validates it and writes `public/experiment-results.json` with only counts and decision figures. The script makes no network request and refuses credential-looking fields. It does not estimate or fill in missing values.

The client shows that snapshot only while its `asOf` timestamp is within 24 hours. Otherwise it shows **Results unavailable**. Flagsmith remains authoritative.

## Reproducible local checks

```bash
npm.cmd run typecheck
npm.cmd test
npm.cmd run verify
npm.cmd run check
```

`npm.cmd run verify` builds with a dummy client key and intercepts both treatments, the release flag, events and results in Playwright. It verifies client behaviour only; it does not verify remote configuration or produce experiment results.

## Decision rule

Treat simulated traffic as plumbing verification, not evidence. Interpret real results in Flagsmith once at least 50 identities per arm and at least five conversions per arm are present, and only when there is no sample ratio mismatch. A change is shipped only after a clear real-traffic result: positive lift, more than 95% chance to beat control, a credible interval clear of zero, and no guardrail regression. A winner is shipped by changing the served value in Flagsmith, not by client-side logic.

Private interpretation notes, screenshots and the verification table are kept in the git-ignored `.private/` folder.
