# Applywise

A job-search assistant designed to find roles, prepare applications from a verified profile, and use Gmail status messages to maintain a private tracker. Follow-up emails and social outreach stay drafts for the user to review. The current app supports manual Gmail status scans and on-demand job pulls from a16z, Sequoia, Work at a Startup, and configured public Greenhouse, Ashby, Lever, and standard Workday boards. Background scans and ATS form filling/submission are not connected.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000.

Without an API key, the app prepares a local keyword-based first draft from the resume and job description. For AI-assisted tailoring, choose `AI_PROVIDER=gemini`, `groq`, or `openai` in `.env.local`, then set that provider's server-only key and model. The Gemini default is:

```env
AI_PROVIDER=gemini
GEMINI_API_KEY=your_private_gemini_key
GEMINI_MODEL=gemini-3.5-flash-lite
GROQ_API_KEY=your_private_groq_key
GROQ_MODEL=openai/gpt-oss-20b
```

With `AI_PROVIDER=gemini`, Groq is used automatically only when Gemini returns a rate or quota limit response. Groq must be configured for fallback to work. Keys are read only by the server route and must not use a `NEXT_PUBLIC_` prefix. In Vercel, add the same variables under **Project → Settings → Environment Variables**, then redeploy.

To enable sign-in and cross-device sync, create a Supabase project, enable Google as an Auth provider, and add your app's origin to Supabase's allowed redirect URLs. Apply database changes from `supabase/migrations/` using the Supabase GitHub integration or the CLI. Set these values in `.env.local` and Vercel:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_public_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_server_only_service_role_key
GMAIL_TOKEN_ENCRYPTION_KEY=base64_encoded_32_byte_key
GOOGLE_CLIENT_ID=your_google_oauth_client_id
GOOGLE_CLIENT_SECRET=your_google_oauth_client_secret
```

For Gmail sync, enable the Gmail API in the Google Cloud project, configure the OAuth consent screen for `https://www.googleapis.com/auth/gmail.readonly`, and configure its Supabase Google provider credentials and callback URL. Add test users if the OAuth app is still in testing. Sign in or use **Reconnect Gmail** in Integrations to grant the read-only access and save a refresh token.

The app uses Supabase Auth and row-level security for each user's private workspace. Gmail refresh tokens are encrypted server-side, and Gmail OAuth requests only read-only mailbox access. Sync stores extracted status signals, never message bodies. The Gmail integration card checks whether a Gmail refresh token was saved separately from general Google sign-in and offers a reconnect action. Run the mocked Gmail checks with `npm run test:gmail`. Never put a Supabase service-role key in browser environment variables. Without Supabase configuration, the app stays in local browser mode.

## What the prototype does

- Saves your master resume and application drafts in browser local storage.
- Tailors a summary, relevant experience, skills, and cover letter to a pasted job description.
- Flags terms from the description that do not appear in the supplied resume, so you can add evidence only when it is accurate.
- Lets you edit drafts, download a plain-text application packet, and track review, applied, interview, and closed statuses.
- Includes your named job-board directory and preferences for India compensation, locations, international countries, sponsorship, and a rule-bound auto-submit setting.
- Manually pulls public openings from a16z, Sequoia and Work at a Startup, plus configured Greenhouse, Ashby, Lever and standard Workday boards. Workday and YC/VC results expose listing metadata only where the source provides it. Results show title/skill relevance and location/sponsorship evidence separately.
- Lets you add individual matches or all results to a saved apply queue, then open portals one at a time and record your confirmation after you submit.
- Manually scans up to 100 recent Gmail job-related messages for application, interview, selection, offer, rejection, follow-up, recruiter, and possible-scam signals. It returns only derived status events; message bodies are not stored. The 30-day ghosting label and average rejection time are estimates based on matching company and role text.
- Keeps email, LinkedIn, and X outreach as editable unsent drafts, plus a rotating daily DSA question and AI engineering concept.
- Stores your auto-submit preference, but does not submit applications automatically. The background schedule, ATS browser form filling/submission, and LinkedIn/X account integrations are not connected yet. Gmail scanning is manual.

Without Supabase configured, browser storage is local to the current device. Cross-device sync is available after you connect your own Supabase project. Gmail scans are manual and user-triggered; scheduled inbox scans, direct ATS browser filling/submission, LinkedIn/X account APIs, and full email-to-application record matching remain future work. See [PRODUCT_SCOPE.md](PRODUCT_SCOPE.md) and [RESEARCH_FINDINGS.md](RESEARCH_FINDINGS.md) for architecture and reuse decisions.

## Deploy to Vercel

Import this GitHub repository in Vercel. The framework is Next.js, with `npm run build` and `.next` configured as the output directory in `vercel.json`. Do not set the output directory to `public`; that folder is only for static assets. Add the optional AI environment variables before deploying to enable AI tailoring.


## Manual discovery

Select Discover > Pull jobs. A blank board list uses Stripe, OpenAI, Palantir, a16z and YC. Custom URLs in Preferences replace those defaults (one per line, up to 12). Direct role-title matches take priority, then location and fit. Counts are before filtering and deduplication. Up to 120 results are shown.

- a16z searches the first two role phrases. YC reads the featured jobs at www.ycombinator.com/jobs, including when given www.workatastartup.com. These are partial public listings and can lack descriptions.
- Workday accepts employer sites such as https://nvidia.wd5.myworkdayjobs.com/NVIDIAExternalCareerSite and requests the first 20 listings for the first role. HTTP 429 means the source limited requests. Retry later. Sequoia requires manual browsing.
- Role search phrases go to a16z and Workday when selected. Skills and location ranking run on the app server. No application is submitted by a pull.
- Run node scripts/check-discovery.mjs http://127.0.0.1:3000 against the running app to check live providers and mixed success/failure handling. Public source outages can fail this check.
