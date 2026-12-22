import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Who runs Fitcheck, as the terms and refund pages name them. Set
 * LEGAL_NAME to the name on your Paddle account and CONTACT_EMAIL to a
 * support address; Paddle checks both when it reviews the site.
 */
export const LEGAL_NAME = process.env.LEGAL_NAME || "the operator of Fitcheck";
export const CONTACT_EMAIL = process.env.CONTACT_EMAIL || null;

/** The shared layout of the privacy, terms, refunds and pricing pages. */
export function LegalPage({
  title,
  updated,
  intro,
  children,
}: {
  title: string;
  updated?: string;
  intro?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 py-12 text-sm leading-relaxed">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {updated ? (
          <p className="text-muted-foreground">Last updated {updated}.</p>
        ) : null}
        {intro}
      </header>
      {children}
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
        <Link href="/" className="underline underline-offset-4">
          ← Fitcheck
        </Link>
        <LegalLinks />
      </p>
    </main>
  );
}

export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 [&_li]:mt-1.5 [&_ul]:list-disc [&_ul]:pl-5">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

export function ContactLine() {
  return CONTACT_EMAIL ? (
    <a
      href={`mailto:${CONTACT_EMAIL}`}
      className="underline underline-offset-4"
    >
      {CONTACT_EMAIL}
    </a>
  ) : (
    <>the feedback button in the app</>
  );
}

const LINKS = [
  { href: "/pricing", label: "Pricing" },
  { href: "/terms", label: "Terms" },
  { href: "/refunds", label: "Refunds" },
  { href: "/privacy", label: "Privacy" },
] as const;

/**
 * Links to the four policy pages, for footers, plus a Contact link once
 * CONTACT_EMAIL is set (Paddle wants one reachable from the homepage).
 */
export function LegalLinks({ className }: { className?: string }) {
  const linkClass =
    className ?? "underline-offset-4 hover:text-foreground hover:underline";
  return (
    <>
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} className={linkClass}>
          {l.label}
        </Link>
      ))}
      {CONTACT_EMAIL ? (
        <a href={`mailto:${CONTACT_EMAIL}`} className={linkClass}>
          Contact
        </a>
      ) : null}
    </>
  );
}
