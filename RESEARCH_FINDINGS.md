# Job search and ATS research

## Public job discovery

- **Shelf** (`ggambhirdev/shelf`, Apache-2.0) has working public-source adapters for a16z, Sequoia, Work at a Startup, Workday, Greenhouse, Ashby and Lever. Applywise adapts its public-source request patterns, pagination bounds and normalization; filters are full-time role-focused rather than internship-only. Attribution and license files are in `licenses/` and `THIRD_PARTY_NOTICES.md`.
- **Live checks:** a16z serves rendered job cards with role, company, salary, location, posting time and apply URL. Sequoia exposes a public Consider search interface; it may reject server requests, which the UI reports per source. Work at a Startup exposes a public search endpoint for query terms, with only a subset visible without a WAAS account. Workday is employer-specific, so a career-site URL is required.
- **Applywise trigger:** Discover → Pull jobs fetches the VC directories and any configured employer board URLs. It does not run on a timer. Workday, Greenhouse, Ashby and Lever need one employer board URL per line in Preferences.

## Application form automation

- **JobRollo** (`Partth101/jobrollo`, MIT) uses a local browser, profile-grounded answers, a bounded observe/fill/verify loop, and stops at the submit step. Its Greenhouse, Ashby and Lever adapters are useful references. It does not implement Workday application support yet.
- The Vercel app cannot use a user's local ATS login session or complete MFA/CAPTCHA. A local browser companion is the right next architecture for supported form fill. The current web queue only opens portals and records user-confirmed submissions; it does not fill or submit forms.
- Auto-submit remains off in practice until the app has the user's resume and verified identity, work authorization, sponsorship, pay and screening answers. Unknown required answers must stop for user input. No CAPTCHA, MFA or bot-check bypass.

## Other references

The previously reviewed JobSync ranking and user-provided internship listings remain documented in `THIRD_PARTY_NOTICES.md` and prior project history. Chinese-only Agent-Reach sources were excluded as requested.
