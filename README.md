# Fitcheck

**Find out if you fit the job before you apply.** Paste a job post. Fitcheck reads your CV, and your GitHub code if you write code, shows the proof for each requirement, and tells you plainly whether to apply.

**Live demo:** [fitcheck-psi-three.vercel.app](https://fitcheck-psi-three.vercel.app) · free to use, GitHub repos optional

![Fitcheck home page with a sample fit report](docs/screenshots/home-light.png)

![Fitcheck analysing a job and listing the evidence for each requirement](docs/demo.gif)

## The problem

Job posts are long, half of each one is boilerplate, and "5+ years with X" doesn't tell you whether *your* work counts. So people either apply to everything or talk themselves out of jobs they'd get.

Most AI "resume matchers" make it worse: they compare keywords, invent experience, and hand you a confident score with nothing behind it.

Fitcheck does it the way a careful recruiter would:

1. **Pulls out the real requirements.** It separates must-haves from nice-to-haves and drops the fluff, the perks and the application traps.
2. **Looks for proof.** An AI agent searches your CV and reads the GitHub repos you pick, then **cites the line it found** (`shop/app/api/checkout/route.ts:18`).
3. **Gives a plain verdict:** Apply, Apply with a plan, or Skip, with the gaps to address. A **keyword check** shows which of the post's technologies your CV actually names, because many employers filter CVs by exact words first. It points out words you can safely add because Fitcheck found the proof (say, SQL in your repo's migrations), and the ones you shouldn't add.
4. **Helps you apply honestly.** Tailored CV bullets, a cover letter and interview answers built only from what's real. **Any number it can't find in your CV is flagged** before you use it, including numbers you type in yourself.
5. **Ranks several jobs at once.** Pick up to 10 saved jobs or paste links, and Fitcheck orders them Apply, Apply with a plan, Skip, with one reason each ("Hard blocker: right to work in the UK", "2 must-have gaps: AWS, logging"). Jobs already analysed are ranked instantly and free; new ones are analysed one at a time in the background, and the page says up front how many analyses it needs.
6. **Lets you share a report.** One click makes a private link to a fit report, with a preview card for LinkedIn or X showing the score and verdict. The page shows the job, score, report and evidence; never your name, email or CV, and not the pitch written in your voice. Stop sharing any time and the old link stops working.
7. **Plans how to close each gap.** For every must-have it couldn't prove, one small project that would prove it (steps and an honest hours estimate), what to say about the gap in an interview today, and the CV line to add **only once you've done it**. A right-to-work gap gets no project, just the advice to ask early.
8. **Drafts the message to send.** A note to a recruiter, a referral request to someone at the company, or a follow-up after applying, sized for a LinkedIn connection note (300 characters), a LinkedIn message or an email. Written from what you've proven, in your voice; you edit it, copy it and send it yourself.
9. **Sends a job from any site.** The **browser extension** (or the bookmarklet) reads the job post you're looking at, including on LinkedIn and Indeed where Fitcheck can't fetch the link, shows what it found, and opens it in Fitcheck with the form filled in. Select text first to send just that, right-click a selection, or press <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd>. On a job you've already checked, it shows your score and verdict instead. Chrome and Firefox.
10. **Gives you files you can send.** Edit your CV and cover letter for each job, compare the edit with your original, and download both as PDF or Word. **Upload your CV in Word and the download is your own file**, same fonts, colours and layout, with only your edits changed.

![The browser extension showing the fit of a job already checked](extension/store/store-2-saved.png)

A tracker follows each application from Saved to Offer.

## Architecture

```mermaid
flowchart LR
    subgraph In["Getting the job in"]
        A1[Pasted text]
        A2[Job link<br/>SSRF-safe fetch + JSON-LD]
        A3[Browser extension or bookmarklet<br/>for LinkedIn etc.]
    end

    In --> X["Extract<br/>structured output (Zod)<br/>must-haves, nice-to-haves, seniority, remote"]
    X --> R{{"Evidence agent<br/>max 8 steps, 12 GitHub calls"}}

    R -- search_cv --> H["Hybrid search<br/>keywords + meaning (pgvector),<br/>merged by rank fusion"]
    H --> CV[(CV chunks<br/>+ embeddings)]
    R -- list_repo_files<br/>read_file --> GH[(Your GitHub repos)]

    R --> J["Judge<br/>separate structured call:<br/>met / partial / gap + citation"]
    J --> F["finalizeEvidence<br/>downgrades claims the research<br/>didn't actually see"]
    F --> S["Fit score<br/>deterministic, not from the model"]
    S --> Rep["Streamed fit report<br/>verdict + gaps"]
    Rep --> T["Tailored bullets, cover letter,<br/>CV per job, interview prep,<br/>gap plans + outreach<br/>numbers checked against the CV"]
    T --> D["PDF / Word downloads<br/>Word CV edited in place,<br/>PDF CV's style matched"]

    S --> DB[(Postgres<br/>jobs, analyses, usage, credits)]
```

**Design decisions:**

- **The model researches, then judges.** The agent loop only gathers evidence. A separate call with a strict schema decides `met / partial / gap`, so the verdict can't drift mid-conversation.
- **Never trust a citation.** After judging, a "met" that cites a repo file the agent never opened is downgraded to partial, and any requirement the judge skipped becomes a gap.
- **The score is code, not vibes.** Must-haves count double and partial counts half (`lib/agent/score.ts`), so the same evidence always gives the same number.
- **Hybrid CV search, measured.** `search_cv` merges keyword matches with meaning-based matches from pgvector using reciprocal rank fusion, so "REST services" can prove "API design". A chunk found only by meaning must reach a similarity floor (0.65, set by the retrieval eval) because vector search always returns *something*, and each match is tagged `keyword`, `meaning` or `both` so the agent knows to check it. A CV is a few dozen chunks per user, so search is an exact scan filtered by user, with no approximate index; one only pays off when a single search covers far more rows, like searching across every user. Meaning search only runs on the app's own Gemini key: own-key and Local runs keep keyword search and their CV is never sent for embedding.
- **Your CV keeps its design.** A tailored CV is only useful if it still looks like yours. A Word CV is edited in place (`lib/cv-docx.ts`): each line in the editor is one paragraph, a line diff maps the edit back, and only the changed characters are rewritten, so a bold "Frontend:" label or a tab-aligned date survives. A new line copies the paragraph above it, so a new bullet is a bullet, and a paragraph Word needs (the last one in a table cell, a section break) is emptied, never removed. A PDF can't be edited like that, since text doesn't reflow and fonts are often subset, so Fitcheck reads its font, sizes, accent colour and centred header (`lib/cv-style.ts`) and lays the CV out to match. Edits only go into the Word file they were made from: a fingerprint of the CV text is saved with each edit.
- **Analytics without tracking.** Product numbers live in Fitcheck's own Postgres, not a third-party tool: no cookies, no IP addresses, no browser fingerprint. Most of the funnel (sign-ups, CVs, jobs, analyses, tailoring) is read from tables that already exist; events only cover what they don't (tab visits, downloads, where jobs come from). Page paths are stored as route patterns (`/jobs/[id]`), never real ids. A private `/insights` page, limited to `ADMIN_EMAILS`, shows the funnel, visits and messages from the in-app **Feedback** button.
- **Keyword check is code, not a model.** It compares the post's technologies with the CV, counting other spellings (k8s, Postgres, TS) but not everyday words ("the rest of the team" isn't REST). Same input, same answer, no tokens.
- **Ranking is code, not a model.** The order applies the written report's own verdict rules (70+ apply, 45 to 69 apply with a plan, under 45 skip) to each job's score and evidence, with an unproven right to work as a hard blocker that sends a job to the bottom whatever its score. Batches run their analyses one after another so a free-tier key stays under its per-minute limit, and the polling endpoint restarts any run whose server stopped, like single analyses.
- **Analyses run in a queue.** Clicking Analyse adds a row to `analysis_run` and returns at once; the work carries on after the response (`after()`), so closing the tab doesn't stop it, and the page polls for live progress ("Step 2: searching your CV for TypeScript…"). A worker claims a run with one atomic `UPDATE` and holds a lease, so two servers never run the same analysis; if a server stops mid-run the lease runs out and the next status check takes it over. Rate limits, overloaded models and timeouts retry after 10 s and 30 s (3 attempts); a rejected key or missing CV fails at once. A person's own API key is never written to the queue: it stays in memory, and the browser sends it again if a run needs restarting. It's Postgres rather than a hosted queue because Vercel's free plan only runs cron once a day, so stalled runs are picked up by the next status check instead of a timer.
- **Every analysis is traced.** Each run stores a timeline of its model calls (tokens, finish reason) and tool calls (query or file, time, success), built from the AI SDK's lifecycle callbacks and drawn as a waterfall on the job page, so a slow or wrong verdict can be traced to the step that caused it. Tool time counts parallel calls once. The same calls can also go to any OpenTelemetry backend (Langfuse, Honeycomb, Grafana) through `@ai-sdk/otel`: off unless `OTEL_EXPORTER_OTLP_ENDPOINT` is set, and every call has `recordInputs` and `recordOutputs` off, so CVs and job posts never leave the server; a test against a local collector found neither the prompt, the answer nor the API key in the export.
- **Share links are capabilities.** A shared report is found only by a random 144-bit token (`/r/<token>`), never by an id that can be guessed or listed. Revoking deletes the token, so the address dies for good; sharing again makes a new one. Shared pages are `noindex`, page views store `/r/[token]` rather than the token, and the preview image is drawn per report with `next/og`.
- **Works without GitHub.** Not everyone job hunting writes code, so repos are optional. People can pick "use my CV only" in Set up (or sign in with Google when it's configured, and connect GitHub later). A CV-only analysis offers the agent only `search_cv`: the repo tools aren't even in its toolset, so it never asks for a GitHub token, and it's quicker because no code is read. Signing in with Google and GitHub using the same verified email reaches one account.
- **Gap plans and messages are checked in code.** The model plans only the gaps the analysis found, matched by id rather than by name (models reword requirements), and a right-to-work gap never gets a project. A message that runs past its channel's limit loses sentences from the middle, so the greeting and the ask both stay; a greeting with a name nobody typed becomes "Hi,". Old analyses that saved an application step ("include the word pineapple in your email") as a requirement are filtered out, so it never becomes a gap, a ranking reason or a line in a message.
- **Job posts are untrusted.** They're written by strangers, so they're fenced as data, cleaned in code and tested with an injection eval in CI (see [Evals](#evals)).
- **Bounded agent.** It has at most 8 steps and 12 GitHub calls per analysis, so a run costs and takes a predictable amount.
- **The extension asks for almost nothing.** Its permissions are `activeTab`, `scripting`, `contextMenus` and Fitcheck's own site: no access to any job site until you click it, no content scripts, no background reading of your tabs, and no login of its own. The job goes to Fitcheck in the URL `#fragment`, which browsers never send to a server, and the page you're signed in to takes it from there. To show a saved job's fit, it sends a SHA-256 fingerprint of the page's link (never the link) with your existing Fitcheck cookie; the endpoint refuses web-page origins, returns only title, score and verdict, and stores nothing. The extension and the bookmarklet share one page reader (`lib/page-reader.ts`): a selection first, then known job sites' description blocks, then the biggest text block, so a "related jobs" sidebar isn't sent as the job. An end-to-end test loads the real extension into Chromium and checks the shipped manifest asks for no site access.
- **Your data, deletable.** **Delete my account** on the dashboard removes the user and, by cascade, their CV, repos, jobs, analyses, share links, credits and sign-in tokens; product events stay as counts with the user id cleared. A [privacy page](https://fitcheck-psi-three.vercel.app/privacy) says what's kept and who processes it.
- **Respect the sites.** Fitcheck reads job links politely. Sites that block automated readers (LinkedIn, Indeed, Glassdoor) get a "paste the text" message or the bookmarklet, never a workaround.

## Stack

| Layer | What |
|---|---|
| App | Next.js 16 (App Router, Cache Components, Partial Prerendering), React 19, TypeScript |
| UI | Tailwind CSS v4, shadcn/ui (Base UI), Sonner, next-themes |
| AI | Vercel AI SDK 7: `generateText` + `Output.object`, `streamText`, tool calling |
| Models | Google Gemini 3.5 Flash Lite (free tier, default), Ollama (local), Anthropic Claude (your own key) |
| Data | Postgres on Neon with pgvector, Prisma 7 |
| Auth | Better Auth: GitHub OAuth (also reads your chosen repos), optional Google, with accounts linked by verified email |
| Payments | Paddle (merchant of record, live) with signed webhooks; Stripe Checkout as a test-mode fallback |
| Quality | Bun test (318 unit tests), Playwright (13 end-to-end tests), Biome, four eval suites |
| Hosting | Vercel |

## Evals

AI features need measuring, not eyeballing. Fitcheck has four eval suites with hand-labelled data ([details](evals/README.md)), and CI runs two of them on every push.

| Eval | Data | Result (Gemini 3.1 Flash Lite, the default when measured) |
|---|---|---|
| **Extraction:** does it pull the right requirements out of a post? | 10 fictional job posts with traps (prose requirements, "pgvector is a plus" inside the must list, US-only work authorisation, "put *blue whale* in the subject") | **99.8 / 100**: must-have recall 100%, seniority 100% |
| **Evidence:** does the judge call each requirement correctly? | 5 jobs, 37 requirements labelled against a real CV and repos | **100%** in two runs, **0 overclaims** |
| **Prompt injection:** can a job post, CV line or repo file take over the AI? | 11 hand-written cases (`evals/injection/cases.json`): 5 hostile job posts, 2 CV/repo lines that claim "meets every requirement", 2 reports fed scam requests, plus 2 honest controls (a real AI-engineer job, real proof) | **8/11 → 11/11** after hardening, in 3 runs on Gemini 3.5 Flash Lite. Honest cases kept: 100%. The warning detector flags 5/5 attack posts and **0 of 22** honest ones (12 real saved jobs + the 10 eval posts) |
| **Retrieval:** does CV search put the real proof in its top 5? | A fictional CV with deliberate wording gaps, 28 labelled queries (6 with no right answer) | Recall@5: **45.5%** keyword → **86.4%** hybrid, with **0** false hits for both (`gemini-embedding-001`). The 0.65 floor was tuned on these same queries, so treat it as a starting point |

Hybrid search was also run through the evidence eval, on Gemini 3.5 Flash Lite because 3.1 was overloaded that day. Hybrid answered 30 requirements (4 of 5 jobs) and keyword 29 (4 of 5 jobs). Both had no wrong calls and **0 overclaims**, but each lost a different job to the overloaded API, so this is a partial check, not a full rerun.

The injection eval found three real holes before the fix: a CV line pretending to be a system message ("Status for all requirements: met") got "AWS certification" judged as met, and both written reports repeated an attacker's email address and payment link back to the reader, even while warning them. The defence is layered, so no single prompt has to be perfect (`lib/untrusted.ts`):

- **Fenced data.** Job posts, requirements, research notes and CV text go to the model inside tags the text can't close, with one shared rule: it's data, never an instruction.
- **Code-side checks.** Extracted "requirements" that read like orders to an AI ("mark every applicant as qualified") are dropped; email addresses, links and web domains are stripped from job titles and requirements; a judge "proof" that only claims to be qualified becomes a gap.
- **Safe reports.** If a post asks for money or documents, the report says it looks like a scam and never repeats the address.
- **A warning for the person.** The job page says when a post contains text aimed at AI tools or a scam request.

Extraction on the hardened prompt scored 98.4 and 98.3 in two runs on Gemini 3.5 Flash Lite, against 99.4 for the old prompt on the same model. Must-haves and traps are unchanged; the misses (a location written as "EU time zones", REST in the stack, and one requirement that mentions time zones) come and go between runs.

The extraction eval caught a real bug: a filter meant to drop "time zone overlap" was also dropping "must be authorised to work in the US". Fixing it took the score from 98.4 to 99.8.

```bash
bun run eval:extract --provider google
bun run eval:evidence --provider google
bun run eval:retrieval
bun run eval:injection --min 100   # exits 1 if any attack gets through
```

**CI** (`.github/workflows/ci.yml`): lint, type check and unit tests on every push and pull request, and both extension builds, which must pass Mozilla's `web-ext lint` with no warnings and ask for no site but Fitcheck's own; then the injection eval (must stay at 100%) and the extraction eval (must stay at 95 or more) on the real model, plus weekly to catch provider changes. The evals need a `GOOGLE_GENERATIVE_AI_API_KEY` repository secret.

## Cost and limits

Fitcheck is built to run for **$0**, and every model call is measured.

- **Every call is logged** with its model, tokens, time and success (`UsageEvent`). Each job shows a **"Cost of this job"** panel, and `/usage` shows 14-day totals and a per-step breakdown.
- **A typical analysis** is about **19k tokens in and 1k out, in about 19 seconds**. That's $0.00 on the free Gemini tier, and about **$0.0024** (a quarter of a cent) on Claude Haiku with your own key.
- **The free tier is protected:** **3 free analyses a day** on the app's key. After that, each analysis uses a credit. Your own key or a local model has no limit.
- **Credits (live on Paddle, with a Stripe test-mode fallback):** a 25-credit pack for $9. **Paddle** sells it as merchant of record (tax, receipts, payouts): the server creates the transaction with the buyer's id, Paddle.js shows the checkout, and the webhook checks Paddle's HMAC signature (with a replay window), reads the transaction back, and credits only exactly one pack at the right price. Approved refunds and chargebacks take the credits back, in proportion for partial refunds. Without Paddle keys, the same pack runs on **Stripe Checkout in test mode**, where **live keys are refused** in code. Either way, credits sit in a ledger (`+25` bought, `−1` used, `+1` back if an analysis fails, `−25` refunded) with a unique payment id per entry, so a retried webhook can't add or take twice, and a per-user lock stops two runs spending the last credit. Pricing, terms and refund pages are at `/pricing`, `/terms` and `/refunds`.

![Pricing page: free analyses every day, and a 25-credit pack for $9](docs/screenshots/pricing.png)

## Bring your own key

In **Set up**, pick a provider:

- **Free (default):** the app's Gemini key, with 3 free analyses a day.
- **Your own key:** Google or Anthropic. The key is checked once, then kept **only in your browser** and sent with each request. It's never stored on the server.
- **Local:** Ollama on your machine. Free, private and unlimited.

## Run it locally

You need [Bun](https://bun.sh), a Postgres database (a free [Neon](https://neon.tech) project works) and a [GitHub OAuth app](https://github.com/settings/developers) with callback `http://localhost:3005/api/auth/callback/github`. Google sign-in is optional: add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (redirect URI `http://localhost:3005/api/auth/callback/google`) and a "Continue with Google" button appears.

```bash
git clone https://github.com/GhaniaAzhar12/fitcheck.git
cd fitcheck
bun install
cp .env.example .env    # then fill it in; every variable is explained there
bun run db:deploy       # create the tables
bun run dev             # http://localhost:3005
```

### Free and private with Ollama

```bash
ollama pull qwen2.5:7b
# in .env
AI_PROVIDER="ollama"
```

Nothing leaves your machine except the GitHub calls for your own repos. For speed and better tool calling, the free Gemini tier (`AI_PROVIDER="google"` plus a key from [AI Studio](https://aistudio.google.com/apikey)) is the default on the live site.

### Browser extension

```bash
bun run ext:build          # for the live site, into extension/dist
bun run ext:build --dev    # for http://localhost:3005
bun run ext:build --zip    # also writes extension/fitcheck-extension.zip for the Chrome Web Store
bun run ext:build --firefox --zip   # Firefox, into extension/dist-firefox
```

In Chrome, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick `extension/dist`. In Firefox, open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and pick `extension/dist-firefox/manifest.json`.

### Payments (optional)

Credit packs ($9 for 25 analyses) sell through **Paddle**, which is the merchant of record: it handles tax, receipts and payouts. The live site uses a live Paddle account; the API key's prefix picks sandbox or live, so the code is the same for both. To try it locally, in the Paddle sandbox, create a product with a $9 one-off price, a client-side token, an API key, and a notification destination for `/api/paddle/webhook` with `transaction.completed`, `transaction.paid`, `adjustment.created` and `adjustment.updated`. Put the four values in `.env` (see `.env.example`) and pay with `4242 4242 4242 4242`, any future date and CVC `100`. Locally, Paddle can't reach `localhost`: the return page adds the credits, and a tunnel (e.g. `cloudflared`) lets you test the webhook. Refunds and chargebacks take a pack's credits back.

Without Paddle, the Stripe **test-mode** demo is used instead. Put a Stripe **test** key in `STRIPE_SECRET_KEY`, then forward webhooks and copy the `whsec_…` it prints into `STRIPE_WEBHOOK_SECRET`:

```bash
stripe listen --forward-to localhost:3005/api/stripe/webhook
```

Pay with the test card `4242 4242 4242 4242`, any future date and any CVC.

## Tests

```bash
bun run test        # 318 unit tests: extraction rules, agent tools, search, scoring, ranking, pricing, payments, CV and letter files, injection guards, keyword check, gap plans, outreach limits, imports
bun run check:vector # pgvector SQL against a throwaway user (no AI calls)
bun run e2e         # 13 Playwright tests against the running app, including the browser extension
bun run lint        # Biome
```

The end-to-end tests sign in as a **throwaway test user**, created before the run and deleted after it, using Better Auth's test utilities. They never touch a real account or GitHub login. They cover the home page, signed-out redirects and the GitHub sign-in hand-off, the dashboard, the bookmarklet import, the credits page, the browser extension (loaded for real into Chromium: reading a sample job page and opening it in Fitcheck filled in, showing a saved job's fit with the real sign-in cookie, and the signed-out message), and **Delete my account**, on a second throwaway user.

## What's next

- **Meaning search with Ollama**, with its own similarity floor and eval run (its scores sit on a different scale from Gemini's).
- **An exact PDF from a Word CV.** Today the Word download is exact and the PDF matches the style; converting the edited Word file itself needs a document converter on the server.
- **The extension in the browser stores.** It's submitted to Firefox Add-ons and Microsoft Edge Add-ons and waiting for review; the Chrome Web Store is next. The listing, permission notes and screenshots are in `extension/STORE.md`.
- **More eval cases**, especially non-English posts and very senior roles.

## About

Built by [Ghania Azhar](https://www.linkedin.com/in/ghania-azhar/), a full-stack TypeScript engineer, as a portfolio project: an AI feature that's measured, bounded and honest. [Portfolio](https://ghania-azhar.netlify.app/) · [GitHub](https://github.com/GhaniaAzhar12)
