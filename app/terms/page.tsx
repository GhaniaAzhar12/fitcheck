import type { Metadata } from "next";
import Link from "next/link";

import {
  ContactLine,
  LEGAL_NAME,
  LegalPage,
  Section,
} from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Terms · Fitcheck",
  description: "The terms for using Fitcheck and buying credit packs.",
};

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of service"
      updated="22 December 2026"
      intro={
        <p>
          Fitcheck is provided by {LEGAL_NAME} (“we”). By using Fitcheck you
          agree to these terms.
        </p>
      }
    >
      <Section title="What Fitcheck does">
        <p>
          Fitcheck compares a job post with your CV and the code you choose to
          share, and gives you a fit score, the evidence behind it, and help
          with applying. It uses AI models, which can be wrong: check what it
          says before you rely on it. It doesn't apply to jobs for you and
          doesn't guarantee interviews or offers.
        </p>
      </Section>

      <Section title="Your account and content">
        <ul>
          <li>
            You sign in with GitHub or Google and are responsible for what
            happens under your account.
          </li>
          <li>
            Your CV, code and jobs stay yours. You let us process them only to
            run Fitcheck for you, as described in the{" "}
            <Link href="/privacy" className="underline underline-offset-4">
              privacy policy
            </Link>
            .
          </li>
          <li>
            Only upload content you have the right to use. Don't use Fitcheck to
            break the law, overload the service, or get around its limits.
          </li>
          <li>
            You can delete your account and everything in it at any time from
            your dashboard.
          </li>
        </ul>
      </Section>

      <Section title="Free use and credit packs">
        <ul>
          <li>
            Fitcheck has a free daily allowance of analyses. Extra analyses use
            credits, sold in one-off packs at the prices on the{" "}
            <Link href="/pricing" className="underline underline-offset-4">
              pricing page
            </Link>
            . There's no subscription.
          </li>
          <li>
            Our order process is conducted by our online reseller Paddle.com.
            Paddle.com is the merchant of record for all our orders. Paddle
            provides all customer service inquiries and handles returns.
          </li>
          <li>
            Credits are added to your account once payment is confirmed, don't
            expire while your account exists, and can't be exchanged for cash.
            Deleting your account deletes any unused credits.
          </li>
          <li>
            Refunds follow our{" "}
            <Link href="/refunds" className="underline underline-offset-4">
              refund policy
            </Link>
            .
          </li>
        </ul>
      </Section>

      <Section title="Availability and changes">
        <p>
          We work to keep Fitcheck running but can't promise it will always be
          available or error-free. We may change features, the free allowance or
          prices; price changes never affect credits you've already bought. If
          these terms change, we'll update the date above.
        </p>
      </Section>

      <Section title="Liability">
        <p>
          Fitcheck is provided “as is”. To the extent the law allows, we're not
          liable for indirect losses, or for decisions you make based on its
          output, and our total liability is limited to what you paid us in the
          12 months before the claim. Nothing here limits rights you have under
          consumer law.
        </p>
      </Section>

      <Section title="Contact">
        <p>
          Questions about these terms: <ContactLine />.
        </p>
      </Section>
    </LegalPage>
  );
}
