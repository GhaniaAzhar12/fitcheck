import { describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";

import { CHECKOUT_KIND, CREDIT_PACK } from "./credit-pack";
import {
  creditsForTransaction,
  creditsToReverse,
  type PaddleAdjustmentLike,
  type PaddleTransactionLike,
  paddleEnvironment,
  verifyPaddleSignature,
} from "./paddle-pack";

const SECRET = "pdl_ntfset_test_secret";
const BODY = '{"event_type":"transaction.completed","data":{"id":"txn_1"}}';
const NOW = 1_800_000_000_000;
const ts = String(NOW / 1000);
const sign = (body: string, t = ts, secret = SECRET) =>
  createHmac("sha256", secret).update(`${t}:${body}`).digest("hex");

describe("verifyPaddleSignature", () => {
  const check = (header: string | null, rawBody = BODY, now = NOW) =>
    verifyPaddleSignature({ header, rawBody, secret: SECRET, now });

  test("accepts Paddle's signature of the raw body", () => {
    expect(check(`ts=${ts};h1=${sign(BODY)}`)).toBe(true);
  });

  test("accepts any h1 while a secret is being rotated", () => {
    const old = sign(BODY, ts, "pdl_ntfset_old");
    expect(check(`ts=${ts};h1=${old};h1=${sign(BODY)}`)).toBe(true);
  });

  test("refuses a changed body, wrong secret or missing header", () => {
    expect(check(`ts=${ts};h1=${sign(BODY)}`, `${BODY} `)).toBe(false);
    expect(check(`ts=${ts};h1=${sign(BODY, ts, "other")}`)).toBe(false);
    expect(check(null)).toBe(false);
    expect(check(`h1=${sign(BODY)}`)).toBe(false);
    expect(check(`ts=${ts}`)).toBe(false);
    expect(check(`ts=${ts};h1=not-hex`)).toBe(false);
  });

  test("refuses an old signature, so a captured one can't be replayed", () => {
    const old = String(NOW / 1000 - 3600);
    expect(check(`ts=${old};h1=${sign(BODY, old)}`)).toBe(false);
  });

  test("refuses when no secret is set", () => {
    expect(
      verifyPaddleSignature({
        header: `ts=${ts};h1=${sign(BODY, ts, "")}`,
        rawBody: BODY,
        secret: "",
        now: NOW,
      }),
    ).toBe(false);
  });
});

const PRICE = "pri_pack";
const txn = (
  over: Partial<PaddleTransactionLike> = {},
): PaddleTransactionLike => ({
  id: "txn_1",
  status: "completed",
  currency_code: "USD",
  custom_data: { kind: CHECKOUT_KIND, userId: "user_1" },
  items: [{ quantity: 1, price: { id: PRICE } }],
  ...over,
});

describe("creditsForTransaction", () => {
  test("a completed pack credits the buyer", () => {
    expect(creditsForTransaction(txn(), PRICE)).toEqual({
      userId: "user_1",
      credits: CREDIT_PACK.credits,
    });
    expect(creditsForTransaction(txn({ status: "paid" }), PRICE)).not.toBe(
      null,
    );
  });

  test("credits a pack paid in the buyer's local currency", () => {
    expect(
      creditsForTransaction(txn({ currency_code: "EUR" }), PRICE),
    ).not.toBeNull();
  });

  test("nothing until it's paid", () => {
    for (const status of ["draft", "ready", "billed", "past_due", "canceled"]) {
      expect(creditsForTransaction(txn({ status }), PRICE)).toBeNull();
    }
  });

  test("ignores other transactions on the same Paddle account", () => {
    expect(creditsForTransaction(txn({ custom_data: null }), PRICE)).toBeNull();
    expect(
      creditsForTransaction(
        txn({ custom_data: { kind: CHECKOUT_KIND } }),
        PRICE,
      ),
    ).toBeNull();
  });

  test("refuses anything but exactly one pack at our price", () => {
    expect(creditsForTransaction(txn(), "pri_other")).toBeNull();
    expect(
      creditsForTransaction(
        txn({ items: [{ quantity: 2, price: { id: PRICE } }] }),
        PRICE,
      ),
    ).toBeNull();
    expect(
      creditsForTransaction(
        txn({
          items: [
            { quantity: 1, price: { id: PRICE } },
            { quantity: 1, price: { id: PRICE } },
          ],
        }),
        PRICE,
      ),
    ).toBeNull();
  });
});

const adj = (
  over: Partial<PaddleAdjustmentLike> = {},
): PaddleAdjustmentLike => ({
  id: "adj_1",
  action: "refund",
  status: "approved",
  type: "full",
  transaction_id: "txn_1",
  totals: { total: "900" },
  ...over,
});

describe("creditsToReverse", () => {
  test("a full approved refund or chargeback takes the whole pack", () => {
    expect(creditsToReverse(adj(), "900")).toBe(CREDIT_PACK.credits);
    expect(creditsToReverse(adj({ action: "chargeback" }), "900")).toBe(
      CREDIT_PACK.credits,
    );
  });

  test("a partial refund takes its share, rounded up", () => {
    // $3.60 of $9.00 is 40% of 25 credits.
    expect(
      creditsToReverse(
        adj({ type: "partial", totals: { total: "360" } }),
        "900",
      ),
    ).toBe(10);
    expect(
      creditsToReverse(adj({ type: "partial", totals: { total: "1" } }), "900"),
    ).toBe(1);
    expect(
      creditsToReverse(
        adj({ type: "partial", totals: { total: "5000" } }),
        "900",
      ),
    ).toBe(CREDIT_PACK.credits);
  });

  test("nothing until it's approved, and nothing for credits or warnings", () => {
    expect(creditsToReverse(adj({ status: "pending_approval" }), "900")).toBe(
      0,
    );
    expect(creditsToReverse(adj({ status: "rejected" }), "900")).toBe(0);
    expect(creditsToReverse(adj({ action: "credit" }), "900")).toBe(0);
    expect(creditsToReverse(adj({ action: "chargeback_warning" }), "900")).toBe(
      0,
    );
  });

  test("a partial refund with no amounts takes nothing", () => {
    expect(
      creditsToReverse(adj({ type: "partial", totals: null }), "900"),
    ).toBe(0);
    expect(creditsToReverse(adj({ type: "partial" }), "0")).toBe(0);
  });
});

describe("paddleEnvironment", () => {
  test("reads sandbox or live from the API key", () => {
    expect(paddleEnvironment("pdl_sdbx_apikey_abc")).toBe("sandbox");
    expect(paddleEnvironment("pdl_live_apikey_abc")).toBe("production");
    expect(paddleEnvironment("sk_test_abc")).toBeNull();
    expect(paddleEnvironment(undefined)).toBeNull();
  });
});
