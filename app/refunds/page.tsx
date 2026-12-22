import type { Metadata } from "next";

import {
  ContactLine,
  LEGAL_NAME,
  LegalPage,
  Section,
} from "@/components/legal-page";
import { CREDIT_PACK } from "@/lib/credit-pack";

export const metadata: Metadata = {
  title: "Refund policy · Fitcheck",
  description: "How to get a refund for a Fitcheck credit pack.",
};

export default function RefundsPage() {
  return (
    <LegalPage
      title="Refund policy"
      updated="22 December 2026"
      intro={
        <p>
          Fitcheck credit packs are sold by Paddle.com, our merchant of record,
          on behalf of {LEGAL_NAME}. Refunds go back to the card or account you
          paid with.
        </p>
      }
    >
      <Section title="14-day refunds">
        <ul>
          <li>
            Within <strong>14 days</strong> of buying a pack, you can ask for a
            refund for any reason.
          </li>
          <li>
            If you haven't used any of its {CREDIT_PACK.credits} credits, you
            get the full price back. If you have, you get back the share of the
            price for the credits you haven't used.
          </li>
          <li>
            When a refund goes through, the refunded credits are removed from
            your account.
          </li>
          <li>
            A fit analysis that fails never uses a credit: it's given back
            automatically, so you don't need to ask.
          </li>
        </ul>
      </Section>

      <Section title="How to ask">
        <ul>
          <li>
            Reply to your Paddle receipt email, or find your order at{" "}
            <a
              href="https://paddle.net"
              className="underline underline-offset-4"
            >
              paddle.net
            </a>
            , and request a refund there.
          </li>
          <li>
            Or contact us at <ContactLine /> with the email you paid with.
          </li>
          <li>
            Refunds are usually processed within 5 business days; your bank may
            take a few more days to show it.
          </li>
        </ul>
      </Section>

      <Section title="Your legal rights">
        <p>
          This policy doesn't take away any rights you have under the consumer
          law where you live.
        </p>
      </Section>
    </LegalPage>
  );
}
