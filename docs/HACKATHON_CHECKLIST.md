# Hackathon rules and resources audit

Checked against the official WeMakeDevs **Toggle Wars: The Flagsmith Experimentation Hackathon** pages on 2026-11-28:

- [Overview and tracks](https://www.wemakedevs.org/hackathons/flagsmith)
- [Rules](https://www.wemakedevs.org/hackathons/flagsmith/rules)
- [Resources](https://www.wemakedevs.org/hackathons/flagsmith/resources)
- [Schedule](https://www.wemakedevs.org/hackathons/flagsmith/schedule)

This is a project-readiness audit, not a submission. The public repository and deployment are in place; no registration or submission is claimed.

## Track 01 fit

Official Track 01 (“Test Something Real”) asks for an app with one well-run A/B test: a clear hypothesis, versions behind a flag, a metric from real events, explainable results, and says simulated traffic is acceptable.

| Track 01 expectation | Ahead status |
| --- | --- |
| One experiment done well | One experiment (`1624`) running on one flag with a 50/50 split |
| Clear hypothesis | Exact required hypothesis stored in `src/config.ts` and in Flagsmith |
| Versions behind a flag | `control` default value and keyed `guided` variation on `expense_capture_flow` |
| Metric from real events | `first_expense_saved` primary, `expense_quick_undo` guardrail, both name-only product events |
| Explainable result | Decision rule documented; experiment is running and no result is claimed before the decision window closes |
| Simulated traffic allowed | Optional deterministic runner provided; rates labelled runner inputs, not findings |

## House rules

| Rule | Status |
| --- | --- |
| Teams of 1–4, one submission per team | Not verifiable from code; confirm at registration |
| Every member registers on the WeMakeDevs page | Pending; no registration performed here |
| Hacking 08:00 IST 26 Nov to 20:00 IST 29 Nov; no late submissions | Known deadline; work is local and in progress |
| Head start before the event is allowed | Allowed by the rules |
| Flagsmith must be core to the project | Yes: flag decides the form, `useExperiment` records exposure, events feed metrics |
| Frameworks, libraries, public APIs/datasets allowed | Yes |
| AI assistants allowed; submitter must understand the code | Yes; README and source explain the wiring |
| Public GitHub repo, README with setup + Flagsmith usage, short demo video | Public repo `Shravyaa967/Ahead` pushed, README and `docs/demo.webm` done; live at <https://shravyaa967.github.io/Ahead/> |
| Online and free to enter | No action needed |
| Ownership agreed inside the team | User owns the work; MIT `LICENSE` included |
| Respect, no plagiarism or judging tampering | No issue identified |
| Organisers may disqualify rule breaches; judging final | Acknowledged |

## Official resources used

- [Experimentation docs](https://docs.flagsmith.com/experimentation) and [Create Metrics](https://docs.flagsmith.com/experimentation/create-metrics) / [Create an Experiment](https://docs.flagsmith.com/experimentation/create-an-experiment).
- [Set up with a coding agent](https://docs.flagsmith.com/experimentation/set-up-with-a-coding-agent) for the flag → keyed variation → metrics → experiment sequence.
- [Flagsmith CLI docs](https://docs.flagsmith.com/integrating-with-flagsmith/CLI) for project, environment, feature, variant and raw API calls.
- [Connect a Warehouse](https://docs.flagsmith.com/experimentation/connect-a-warehouse/) to confirm the managed warehouse prerequisite.
- [Experimentation demo video](https://screen.studio/share/zGVJ4wBv) and [demo app](https://github.com/Flagsmith/experimentation-demo-app) are listed by the hackathon as reference material.
- [Bayesian A/B testing](https://www.flagsmith.com/blog/bayesian-a-b-testing) and [statistics glossary](https://docs.flagsmith.com/experimentation/statistics) for the decision rule.

## Submission readiness

Done:

- Working local-first app with one flagged form experiment.
- Flagsmith project, environment, flag, keyed variation, two metrics and experiment created and started.
- 11/11 Playwright wiring assertions, typecheck, unit tests and build passing.
- README with setup, Flagsmith usage, verification, simulator and decision rule.
- MIT license, CI verification workflow and GitHub Pages deployment workflow.
- Public GitHub repository `Shravyaa967/Ahead` pushed with commits authored as `SHRAVYA <shravyaa967@gmail.com>`.
- GitHub Actions secret `VITE_FLAGSMITH_ENVIRONMENT_KEY` configured; latest Verify and Deploy workflows succeeded.
- Live deployment at <https://shravyaa967.github.io/Ahead/>.
- Short demo video recorded at `docs/demo.webm`.

Pending, requiring explicit user action or approval:

- Register the team on the WeMakeDevs site if registration is not already complete.
- Drive traffic and let the running experiment collect data.
- Apply the documented decision rule when results are available.
- Submit before 20:00 IST on 29 November 2026, with explicit approval.

No experiment outcomes or screenshots are asserted here.
