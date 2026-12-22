import "server-only";

import { paddleConfigured } from "@/lib/paddle";
import { paymentsConfigured as stripeConfigured } from "@/lib/stripe";

/**
 * Which checkout sells credits on this copy of Fitcheck. Paddle (real
 * payments, or its sandbox) wins when it's set up; otherwise the Stripe
 * test-mode demo; otherwise none.
 */
export function paymentProvider(): "paddle" | "stripe" | null {
  if (paddleConfigured()) return "paddle";
  if (stripeConfigured()) return "stripe";
  return null;
}
