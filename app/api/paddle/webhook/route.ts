import {
  fulfilTransaction,
  handleAdjustment,
  paddleConfigured,
} from "@/lib/paddle";
import {
  type PaddleAdjustmentLike,
  verifyPaddleSignature,
} from "@/lib/paddle-pack";

/**
 * Paddle calls this when a transaction completes or is refunded. The
 * signature is checked before anything else; then credits are added (once,
 * however many times Paddle retries) or taken back for a refund.
 */
export async function POST(request: Request) {
  if (!paddleConfigured()) {
    return new Response("Payments aren't set up.", { status: 503 });
  }

  // The raw body, exactly as sent: re-serialised JSON would fail the check.
  const rawBody = await request.text();
  const valid = verifyPaddleSignature({
    header: request.headers.get("paddle-signature"),
    rawBody,
    secret: process.env.PADDLE_WEBHOOK_SECRET as string,
  });
  if (!valid) return new Response("Bad signature.", { status: 400 });

  const event = JSON.parse(rawBody) as {
    event_type: string;
    data: { id: string } & Record<string, unknown>;
  };

  switch (event.event_type) {
    case "transaction.completed":
    case "transaction.paid": {
      const result = await fulfilTransaction(event.data.id);
      console.info(
        `[paddle] ${event.event_type} ${event.data.id}: ${result.status}`,
      );
      break;
    }
    case "adjustment.created":
    case "adjustment.updated": {
      const adjustment = event.data as unknown as PaddleAdjustmentLike;
      const result = await handleAdjustment(adjustment);
      console.info(
        `[paddle] ${event.event_type} ${adjustment.action} ${adjustment.id}: ${result}`,
      );
      break;
    }
    default:
      // Not ours to handle; a 200 stops Paddle retrying it.
      break;
  }
  return Response.json({ received: true });
}
