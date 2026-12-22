// The rules for Paddle payments, free of server imports so they can be
// tested on their own: checking a webhook's signature, deciding whether a
// transaction pays for a pack, and how many credits a refund takes back.

import { createHmac, timingSafeEqual } from "node:crypto";

import { CHECKOUT_KIND, CREDIT_PACK } from "@/lib/credit-pack";

/** How old a webhook's timestamp may be. Paddle signs each delivery fresh. */
export const SIGNATURE_TOLERANCE_SECONDS = 60;

/**
 * True when the Paddle-Signature header (`ts=…;h1=…`) matches the raw body.
 * Paddle signs `${ts}:${rawBody}` with HMAC-SHA256 and the destination's
 * secret. There can be more than one h1 while a secret is being rotated.
 */
export function verifyPaddleSignature({
  header,
  rawBody,
  secret,
  now = Date.now(),
}: {
  header: string | null;
  rawBody: string;
  secret: string;
  now?: number;
}): boolean {
  if (!header || !secret) return false;
  let ts: string | null = null;
  const signatures: string[] = [];
  for (const part of header.split(";")) {
    const [key, value] = part.split("=", 2);
    if (key === "ts" && value) ts = value;
    if (key === "h1" && value) signatures.push(value);
  }
  if (!ts || !/^\d+$/.test(ts) || signatures.length === 0) return false;
  if (Math.abs(now / 1000 - Number(ts)) > SIGNATURE_TOLERANCE_SECONDS) {
    return false;
  }

  const expected = createHmac("sha256", secret)
    .update(`${ts}:${rawBody}`)
    .digest();
  return signatures.some((sig) => {
    if (!/^[0-9a-f]+$/i.test(sig)) return false;
    const given = Buffer.from(sig, "hex");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

/** The parts of a Paddle transaction that decide whether to add credits. */
export type PaddleTransactionLike = {
  id: string;
  status: string;
  currency_code: string;
  custom_data: Record<string, unknown> | null;
  items: { quantity: number; price: { id: string } | null }[];
};

/**
 * Who to credit, and how many credits, for a Paddle transaction. Null when
 * it isn't ours, isn't paid, or isn't exactly one of our pack's price: a
 * tampered or partial transaction adds nothing.
 */
export function creditsForTransaction(
  t: PaddleTransactionLike,
  priceId: string,
): { userId: string; credits: number } | null {
  // "paid" is paid but not yet processed by Paddle; "completed" is done.
  if (t.status !== "completed" && t.status !== "paid") return null;
  if (t.custom_data?.kind !== CHECKOUT_KIND) return null;
  const userId = t.custom_data.userId;
  if (typeof userId !== "string" || !userId) return null;
  // No currency check: Paddle may charge in the buyer's local currency. Our
  // price id is the proof of what was bought, at the amount we set.
  if (t.items.length !== 1) return null;
  const [item] = t.items;
  if (item.quantity !== 1 || item.price?.id !== priceId) return null;
  return { userId, credits: CREDIT_PACK.credits };
}

/** The parts of a Paddle adjustment (refund or chargeback) we act on. */
export type PaddleAdjustmentLike = {
  id: string;
  action: string;
  status: string;
  type?: string | null;
  transaction_id: string;
  totals: { total: string } | null;
};

/**
 * How many credits to take back for an approved refund or chargeback of a
 * pack. A full refund takes the whole pack; a partial one takes its share,
 * rounded up. The balance can go below zero if the credits were already
 * spent: no new analyses run until it's topped up again.
 */
export function creditsToReverse(
  adjustment: PaddleAdjustmentLike,
  transactionTotal: string,
): number {
  if (adjustment.status !== "approved") return 0;
  if (adjustment.action !== "refund" && adjustment.action !== "chargeback") {
    return 0;
  }
  if (adjustment.type === "full") return CREDIT_PACK.credits;
  const refunded = Number(adjustment.totals?.total ?? 0);
  const total = Number(transactionTotal);
  if (!(refunded > 0) || !(total > 0)) return 0;
  const share = Math.min(refunded / total, 1);
  return Math.ceil(CREDIT_PACK.credits * share);
}

/** Paddle's sandbox or live environment, from the server API key. */
export function paddleEnvironment(
  apiKey: string | undefined,
): "sandbox" | "production" | null {
  if (!apiKey) return null;
  if (apiKey.startsWith("pdl_sdbx_")) return "sandbox";
  if (apiKey.startsWith("pdl_live_")) return "production";
  return null;
}
