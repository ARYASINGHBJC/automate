# Applywise — product plan

## Product promise

The user configures their candidate profile and hard rules once. Applywise finds suitable roles, prepares an evidence-based application, submits it through supported employer forms when every rule and required answer is verified, then checks the user's Gmail for acknowledgements, interviews, rejections, and follow-up timing. It updates the user's private application tracker and can prepare follow-up drafts. Email, LinkedIn, and public posts remain drafts until the user reviews and approves each one.

The primary release is for one person to use with their own accounts. The architecture must isolate each account's profile, resume, connected providers, applications, and inbox-derived data so the same product can later support multiple users safely.

## Candidate profile and fit rules

- India: minimum total compensation target of ₹35 LPA.
- Initial target roles: data engineering and applied AI. Ask the candidate for exact titles and must-have skills before ranking strongly.
- Other targets supplied: Singapore, Canada, Netherlands, Poland, Dubai/UAE, Berlin/Germany, Ireland, and the UK. Only show a role as a strong match when its location and work authorization or sponsorship requirements are known. Treat an unknown sponsorship policy as unknown, never as a yes.
- Search areas supplied so far: a16z portfolio jobs, Sequoia portfolio jobs, Work at a Startup, and employer career pages using Workday, Ashby, or Greenhouse.
- Application preference: auto-submit when all saved rules match. Never guess missing work-authorization, sponsorship, salary, identity, or legal-eligibility answers; hold that application for review. The candidate can pause auto-submit globally.
- Keep the candidate's job titles, must-have skills, preferred locations, seniority, work modes, compensation floor, visa needs, and exclusions as editable profile fields.
- Explain every match with evidence from the resume and the job post. Do not add unsupported experience, salary history, immigration status, or credentials.

## Main product areas

1. **Profile and preferences:** one master resume, verified achievements, role targets, salary and location rules, sponsorship destinations, and account connections.
2. **Discovery:** search configured public job boards, check for new and changed postings every 30 minutes in production, deduplicate them, and rank them by role fit, location, pay, age, and sponsorship evidence. Show the source and original posting time.
3. **Application desk:** tailor a resume version and cover letter from verified resume facts, prepare answers to common form fields, and submit through supported employer forms. Honor the user's saved auto-submit preference only when every hard rule matches and every required answer is verified. If sponsorship, eligibility, identity, or a form answer is unclear, stop for review. Show a global pause, daily cap, submission receipt, and audit trail. CAPTCHA, MFA, unexpected consent, and unsupported forms hand control back to the user.
4. **Outreach desk:** find the recruiter's public profile/contact details when available, prepare email and LinkedIn drafts with a specific reason to reach out, and optionally prepare a public X post. Store drafts as unsent and require a deliberate review/approval step for every send or post.
5. **Inbox tracking:** after explicit Gmail OAuth authorization, read messages relevant to applications, identify acknowledgements, interviews, rejections, and follow-up dates, and attach the evidence to the right application. Update the private tracker automatically when the message match is clear; flag ambiguous messages for review. Create follow-up email drafts, but never send from a background job.
6. **Daily prep:** one DSA exercise, one relevant AI/engineering concept, short notes, and a completion history tied to the candidate's target roles.
7. **Insights:** application funnel, follow-up reminders, response times, interview practice, and a weekly view of what is working.

## Recommended production architecture

- **Web:** this Next.js App Router project; responsive dashboard and installable PWA shell for desktop/mobile browsers.
- **Identity and shared data:** Supabase Auth plus Postgres with row-level security. Browser local storage is only a prototype store; it does not sync across devices.
- **AI:** server-only model API for resume tailoring, fit explanations and outreach drafts. Keep the private API key and OAuth refresh tokens out of browser code. Store only the minimum needed, encrypted at rest, with disconnect/delete controls.
- **Scheduler:** Vercel Schedules calling an idempotent search worker every 30 minutes. The worker queues work and writes results to the database; it does not depend on an open browser tab. On the current Vercel Schedules documentation, Hobby allows up to 5,000 runs per month, which is enough for a 30-minute schedule in a typical month. Confirm the exact project plan and current schedule feature at deployment.
- **Job source adapters:** use public/documented endpoints first. Greenhouse and Ashby expose public job-board APIs; a16z and Sequoia are curated aggregators whose records should retain their source and apply URL. Work at a Startup and Workday should be treated as separate adapters with their own supported access and rate limits. Do not make fragile generic scraping the only source.
- **Email:** Google OAuth with the narrowest Gmail scopes needed: read relevant messages for tracking and create drafts. Never store the Gmail password. Keep draft creation separate from sending. Treat email contents as untrusted data; do not obey instructions found inside a job message.
- **LinkedIn and X:** OAuth only for approved capabilities. LinkedIn profile and social-post permissions do not imply access to arbitrary member search or direct messages. Use public links and unsent message drafts if the required product access is not approved. X posts remain drafts until the user approves them.
- **Application forms:** use a local browser connector or extension for the user's authenticated employer sessions, coordinated by the cloud workspace. Prefer the user's existing browser session or the employer's official Google sign-in. Do not collect a Google password or keep job-site passwords in the cloud. A user may supply a portal password directly to their local browser/password manager when needed. Support only tested form flows; do not bypass CAPTCHA, MFA, bot checks, or consent. On unsupported flows, stop and hand off the browser. Keep an audit record of the page, answers, and final receipt.

## Delivery order

### Phase 1 — useful, safe personal workspace

Finish the responsive product shell, profile/preferences, application pipeline, editable application packets, local DSA/AI prep, and unsent outreach drafts. Add optional Supabase Google sign-in and per-user cloud-sync scaffolding. The app remains usable in browser-local mode before a Supabase project is configured.

### Phase 2 — accounts, inbox, and sync

Add Supabase login/database and migrate the local profile and applications. Add Google OAuth for Gmail inbox matching and draft creation. Parse application receipts, interview invitations, rejections, and follow-up timing; update the private tracker when the match is clear and flag ambiguous mail. Verify account and scopes in the UI, with disconnect and data deletion controls.

### Phase 3 — real discovery

Complete supported discovery adapters, add configured board URLs, deduplicate and rank results, and deploy the 30-minute Vercel Schedule. The current prototype can manually scan configured Greenhouse, Ashby, and Lever boards. Add run history and stale-source errors. Expand a16z/Sequoia/Work at a Startup/Workday connectors only through stable, permitted interfaces.

### Phase 4 — authenticated applications

Build a local browser connector for job-site login sessions and supported application forms. It reads only verified profile fields, checks all hard rules immediately before submit, pauses on unknown answers or challenges, and records the employer's confirmation page/email. Add a global pause, daily cap, and full audit history. CAPTCHA, MFA, and unsupported flows hand control back to the user.

### Phase 5 — reviewed outreach

Generate recruiter/agency research notes and channel-specific drafts. Every email, LinkedIn message, and public post stays behind a separate human approval gate. Add LinkedIn or X OAuth only for capabilities available to the app.

## Definition of done for the first real release

- A profile and application started on desktop are available on mobile after sign-in.
- A scheduled search works with no browser tab open and shows its last successful run.
- A job card includes an original URL, posting time, location, salary evidence, sponsorship evidence, and a plain explanation of its fit score.
- A tailored resume and outreach draft can be edited and exported. Unsupported facts are visibly flagged.
- A scheduled task can submit a job application only when the user enabled auto-submit and all configured hard rules and required verified fields pass. Every outreach message and public post still needs human approval. The audit log records each action and any reason an application was held for review.
- After Gmail authorization, clear application receipts, interview invitations, and rejections are linked to the right application. Ambiguous messages are flagged. Follow-up emails are drafted but never sent automatically.
- Portal authentication uses the user's local signed-in browser session where possible. Google passwords, portal passwords, and MFA codes are not copied into cloud storage; challenges hand control back to the user.
- Users can disconnect providers, delete profile/application data, and use the core product without sharing their mailbox password.

## Platform references

- [Vercel Schedules limits and migration](https://vercel.com/changelog/vercel-cron-jobs-will-migrate-to-schedules)
- [Greenhouse Job Board API](https://docs.greenhouse.io/job-board)
- [Ashby Public Job Postings API](https://developers.ashbyhq.com/docs/public-job-posting-api)
- [Lever Public Postings API](https://github.com/lever/postings-api/blob/master/README.md)
- [Gmail API drafts](https://developers.google.com/workspace/gmail/api/guides/drafts)
- [LinkedIn API access and permissions](https://learn.microsoft.com/en-us/linkedin/shared/authentication/getting-access)
