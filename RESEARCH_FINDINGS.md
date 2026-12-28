# Existing projects reviewed

The reference repositories are cloned under `.research/` for local inspection. `.research/` is ignored by the Applywise repository, so their history and bulky source trees are not bundled into the app.

| Project | License and fit | Useful parts considered |
| --- | --- | --- |
| [Gsync/JobSync](https://github.com/Gsync/jobsync) | MIT; mature job tracker and public ATS discovery | Adapted its lexical ranking approach in `lib/discovery/rank.ts`, with the required MIT notice in `THIRD_PARTY_NOTICES.md`. Its full stack and daily Docker scheduler are not a drop-in Vercel deployment. |
| [Simplify Summer 2027 Internships](https://github.com/SimplifyJobs/Summer2027-Internships) | Internship feed, aimed mostly at US/Canada internships; no clear repository license surfaced | Useful listing fields (company, title, location, posting/update dates, source, apply link). Not copied as a data source or code. |
| [Agent Reach](https://github.com/Panniantong/Agent-Reach) | MIT Python CLI; research/discovery tools, not an application tracker | Public web search/read, GitHub, Reddit, LinkedIn public job pages, and X search are relevant later. Chinese-platform adapters are excluded. Its local browser/OpenCLI integrations do not fit Vercel serverless. |
| [CareerOS](https://github.com/pahwajii/CareerOs) | Closest feature set; no clear OSS license surfaced | Product reference for master profile, application tracking, resume tailoring, inbox outreach, and ATS autofill. No code copied. |
| [Open-apply](https://github.com/SpaceCorps/open-apply) | MIT; early CLI | Guardrail ideas: per-company cooldown, daily caps, audit trails, inbox triage. Not copied into submission behavior. |

## What is implemented from the research

- Manual searches against configured public Greenhouse, Ashby, and Lever company boards call their documented public endpoints. Results retain the source URL and posting details.
- Ranking uses a small adapted MIT-licensed JobSync lexical/IDF scorer. It exposes title and skill matches and separately reports location evidence; sponsorship is never inferred from a missing mention.
- Requests are bounded to three boards at a time. Workday, a16z/Sequoia directories, and Work at a Startup remain links/research targets, not live adapters.

## Still needed for production

No background 30-minute scan, email inbox connector, Gmail draft API, automatic application submission, recruiter lookup, or LinkedIn/X send integration is active. Vercel Schedules can invoke a worker, but it still needs authenticated per-user configuration, durable job state, and idempotent run history. Keep outreach as drafts until explicit review; only add auto-submit after hard-rule checks, verified form answers, a global pause, caps, and an audit trail exist.
