# Security

Ahead is a local-first browser app. Planner data stays in `localStorage`, and product events sent to Flagsmith contain names only.

## Keys

- `VITE_FLAGSMITH_ENVIRONMENT_KEY` is a **public client-side** key. The browser receives it by design.
- `FLAGSMITH_SERVER_KEY` is secret and is used only by `scripts/simulate-traffic.mjs`. Never prefix it with `VITE_`, commit it, or paste it into an issue or pull request.

## Reporting a leak

If a server key is exposed, rotate it in Flagsmith immediately, then open a private security advisory or contact the maintainer at <shravyaa967@gmail.com>. Please do not include the secret value in a public report.
