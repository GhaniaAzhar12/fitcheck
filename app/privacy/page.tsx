import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Privacy · Fitcheck",
  description:
    "What Fitcheck and its browser extension collect, why, who processes it, and how to delete it.",
};

const UPDATED = "22 December 2026";

export default function PrivacyPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 py-12 text-sm leading-relaxed">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Privacy</h1>
        <p className="text-muted-foreground">Last updated {UPDATED}.</p>
        <p>
          Fitcheck checks a job post against your CV and code. To do that it has
          to read both. This page says exactly what it keeps, who else handles
          it, and how to delete it.
        </p>
      </header>

      <Section title="What Fitcheck keeps">
        <ul>
          <li>
            <strong>Your account:</strong> your name, email and profile picture
            from GitHub or Google, and the sign-in tokens Fitcheck needs to read
            the GitHub repos you pick.
          </li>
          <li>
            <strong>Your CV:</strong> its text, file name and file (to rebuild
            your edited CV in the same design), and small chunks of it for
            search.
          </li>
          <li>
            <strong>Jobs you add:</strong> the post's text and link, and what
            Fitcheck made from it: requirements, evidence, scores, reports,
            tailored text, interview prep, gap plans and message drafts.
          </li>
          <li>
            <strong>Usage:</strong> which model ran, tokens and time, to show
            your usage and enforce the free limit; and the credit packs you buy
            (which pack, when, and the payment's reference, never your card).
          </li>
          <li>
            <strong>Product numbers:</strong> pages viewed (as route patterns
            like <code>/jobs/[id]</code>, never a real id) and actions like “job
            added”, with a random id per browser tab, in Fitcheck's own
            database. No cookies for this, no third-party analytics, no
            advertising.
          </li>
          <li>
            <strong>Feedback</strong> you send with the feedback button.
          </li>
        </ul>
        <p>
          Fitcheck never sells your data, never uses it for advertising, and
          never trains models on it. It's kept until you delete it.
        </p>
      </Section>

      <Section title="The browser extension">
        <ul>
          <li>
            It reads a page <strong>only when you click it</strong> (or use its
            shortcut or right-click menu). It never runs in the background on
            the pages you visit.
          </li>
          <li>
            When you open it, it sends a <strong>fingerprint</strong> of the
            page's link (a SHA-256 hash) to Fitcheck, with your Fitcheck
            sign-in, to check whether you've saved that job. The link itself
            isn't sent, and the fingerprint isn't stored.
          </li>
          <li>
            The job's text and link go to Fitcheck{" "}
            <strong>only when you press Send to Fitcheck</strong>. They travel
            in the part of the link after <code>#</code>, which your browser
            doesn't send to any server; the Fitcheck page you're signed in to
            fills them into the New job form, and nothing is saved until you add
            the job.
          </li>
          <li>
            It has no account, storage or tracking of its own, and can only
            reach Fitcheck's own site.
          </li>
        </ul>
      </Section>

      <Section title="Who else handles it">
        <ul>
          <li>
            <strong>AI model:</strong> to read jobs and check your CV and code,
            their text goes to the model you choose in Set up. By default that's
            Google Gemini; with your own key, Google or Anthropic; with Local,
            Ollama on your own computer, so nothing leaves it. On the default,
            your CV's chunks also go to Google to make search work by meaning.
            Each provider handles what it receives under its own API terms. Your
            own API key stays in your browser and is never stored by Fitcheck.
          </li>
          <li>
            <strong>Hosting and database:</strong> Vercel runs the app; Neon (in
            the EU) stores the database.
          </li>
          <li>
            <strong>Sign-in and code:</strong> GitHub and Google for signing in,
            and GitHub for reading the repos you choose.
          </li>
          <li>
            <strong>Payments:</strong> Paddle.com, our reseller and merchant of
            record, takes payment for credit packs and handles your card,
            billing address, tax and receipts under its own privacy policy.
            Fitcheck only receives whether you paid and for which pack. A Stripe
            test-mode demo, used on copies of Fitcheck without Paddle, never
            charges a real card.
          </li>
        </ul>
      </Section>

      <Section title="Sharing">
        <p>
          A fit report is private unless you make a share link. A shared page
          shows the job, score, report and evidence, never your name, email or
          CV. Stop sharing and the link stops working.
        </p>
      </Section>

      <Section title="Deleting your data">
        <ul>
          <li>
            Delete a single job from your dashboard: it goes with all its
            analyses and drafts.
          </li>
          <li>
            <strong>Delete my account</strong>, at the bottom of your dashboard,
            deletes your account, CV, repos, jobs, analyses, share links,
            credits and sign-in tokens straight away. Product numbers are kept
            only as counts, with your id removed.
          </li>
          <li>
            To remove the extension, remove it from your browser. It keeps
            nothing.
          </li>
        </ul>
      </Section>

      <p className="text-muted-foreground">
        <Link href="/" className="underline underline-offset-4">
          ← Fitcheck
        </Link>
      </p>
    </main>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 [&_li]:mt-1.5 [&_ul]:list-disc [&_ul]:pl-5">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}
