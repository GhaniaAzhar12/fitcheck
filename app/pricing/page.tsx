import type { Metadata } from "next";
import Link from "next/link";

import { LegalPage, Section } from "@/components/legal-page";
import { CREDIT_PACK } from "@/lib/credit-pack";
import { FREE_ANALYSES_PER_DAY } from "@/lib/usage";

export const metadata: Metadata = {
  title: "Pricing · Fitcheck",
  description: `Free for ${FREE_ANALYSES_PER_DAY} analyses a day. Credit packs for more.`,
};

const price = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: CREDIT_PACK.currency.toUpperCase(),
}).format(CREDIT_PACK.amount / 100);

export default function PricingPage() {
  return (
    <LegalPage
      title="Pricing"
      intro={
        <p>
          Fitcheck is free to use. You only pay if you want more fit analyses in
          a day than the free allowance.
        </p>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2 rounded-xl border p-5">
          <h2 className="text-lg font-semibold">Free</h2>
          <p className="text-3xl font-semibold tabular-nums">$0</p>
          <ul className="list-disc pl-5 text-muted-foreground">
            <li>{FREE_ANALYSES_PER_DAY} fit analyses a day</li>
            <li>Unlimited with your own API key or a local model</li>
            <li>Reports, tailoring, interview prep, gap plans</li>
            <li>Browser extension</li>
          </ul>
        </div>
        <div className="flex flex-col gap-2 rounded-xl border border-primary p-5">
          <h2 className="text-lg font-semibold">Credit pack</h2>
          <p className="text-3xl font-semibold tabular-nums">
            {price}{" "}
            <span className="text-base font-normal text-muted-foreground">
              one-off
            </span>
          </p>
          <ul className="list-disc pl-5 text-muted-foreground">
            <li>{CREDIT_PACK.credits} extra fit analyses</li>
            <li>Credits never expire</li>
            <li>A failed analysis gives its credit back</li>
            <li>No subscription, nothing renews</li>
          </ul>
        </div>
      </div>

      <Section title="How paying works">
        <ul>
          <li>
            Prices are in US dollars. Local sales tax or VAT is added at
            checkout where it applies.
          </li>
          <li>
            Payments are handled by Paddle.com, our reseller and merchant of
            record, who also issues your receipt.
          </li>
          <li>
            Buy a pack from the{" "}
            <Link href="/credits" className="underline underline-offset-4">
              Credits
            </Link>{" "}
            page once you're signed in. Unused credits can be refunded within 14
            days: see the{" "}
            <Link href="/refunds" className="underline underline-offset-4">
              refund policy
            </Link>
            .
          </li>
        </ul>
      </Section>
    </LegalPage>
  );
}
