import "server-only";

import { CHECKOUT_KIND, CREDIT_PACK } from "@/lib/credit-pack";
import { addPurchasedCredits, reversePurchasedCredits } from "@/lib/credits";
import { db } from "@/lib/db";
import {
  creditsForTransaction,
  creditsToReverse,
  type PaddleAdjustmentLike,
  type PaddleTransactionLike,
  paddleEnvironment,
} from "@/lib/paddle-pack";

/**
 * Paddle sells the credit pack for real money, as merchant of record (it
 * handles tax and payouts). Needs four settings; see .env.example.
 */
export function paddleConfigured(): boolean {
  return Boolean(
    paddleEnvironment(process.env.PADDLE_API_KEY) &&
      process.env.PADDLE_WEBHOOK_SECRET &&
      process.env.PADDLE_PRICE_ID &&
      clientToken(),
  );
}

/** "sandbox" (test cards, no money) or "production" (real payments). */
export function paddleMode(): "sandbox" | "production" {
  return paddleEnvironment(process.env.PADDLE_API_KEY) ?? "sandbox";
}

/** The browser-safe token Paddle.js needs. test_ for sandbox, live_ for live. */
export function clientToken(): string | null {
  const token = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN;
  if (!token) return null;
  const expected = paddleMode() === "production" ? "live_" : "test_";
  return token.startsWith(expected) ? token : null;
}

const API = {
  sandbox: "https://sandbox-api.paddle.com",
  production: "https://api.paddle.com",
};

async function paddleApi<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API[paddleMode()]}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${process.env.PADDLE_API_KEY}`,
      "Content-Type": "application/json",
      ...init?.headers,
    },
    cache: "no-store",
  });
  const body = (await res.json().catch(() => null)) as {
    data?: T;
    error?: { code?: string; detail?: string };
  } | null;
  if (!res.ok || !body?.data) {
    throw new Error(
      `Paddle ${init?.method ?? "GET"} ${path}: ${res.status} ${body?.error?.code ?? ""} ${body?.error?.detail ?? ""}`.trim(),
    );
  }
  return body.data;
}

type Transaction = PaddleTransactionLike & {
  details?: { totals?: { total?: string } } | null;
};

/**
 * Starts a checkout for one pack. The buyer's id goes into the transaction
 * on the server, so the browser can't change who gets the credits.
 */
export async function createPackTransaction(userId: string): Promise<string> {
  const txn = await paddleApi<{ id: string }>("/transactions", {
    method: "POST",
    body: JSON.stringify({
      items: [{ price_id: process.env.PADDLE_PRICE_ID, quantity: 1 }],
      custom_data: {
        kind: CHECKOUT_KIND,
        userId,
        credits: CREDIT_PACK.credits,
      },
    }),
  });
  return txn.id;
}

function getTransaction(id: string): Promise<Transaction> {
  if (!/^txn_[a-z0-9]+$/.test(id)) throw new Error("Not a transaction id.");
  return paddleApi<Transaction>(`/transactions/${id}`);
}

/**
 * Adds the credits for a Paddle transaction if it's ours and paid. Called by
 * the webhook (the source of truth) and by the return page. Always reads the
 * transaction back from Paddle, so nothing is taken on trust. Idempotent.
 */
export async function fulfilTransaction(id: string): Promise<{
  status: "added" | "already-added" | "not-paid";
  userId?: string;
}> {
  const txn = await getTransaction(id);
  const grant = creditsForTransaction(
    txn,
    process.env.PADDLE_PRICE_ID as string,
  );
  if (!grant) return { status: "not-paid" };
  const status = await addPurchasedCredits({
    ...grant,
    paddleTransactionId: txn.id,
  });
  return { status, userId: grant.userId };
}

/**
 * Takes credits back for an approved refund or chargeback of a pack we
 * credited. Adjustments for anything else are ignored.
 */
export async function handleAdjustment(
  adjustment: PaddleAdjustmentLike,
): Promise<"reversed" | "already-reversed" | "ignored"> {
  const purchase = await db.creditEntry.findUnique({
    where: { paddleTransactionId: adjustment.transaction_id },
    select: { userId: true },
  });
  if (!purchase) return "ignored";
  const txn = await getTransaction(adjustment.transaction_id);
  const credits = creditsToReverse(
    adjustment,
    txn.details?.totals?.total ?? "0",
  );
  if (credits === 0) return "ignored";
  return reversePurchasedCredits({
    userId: purchase.userId,
    credits,
    paddleAdjustmentId: adjustment.id,
  });
}
