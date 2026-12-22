"use client";

import { initializePaddle, type Paddle } from "@paddle/paddle-js";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

import { startPaddleCheckout } from "./actions";

/**
 * Opens Paddle's checkout over the page. The transaction is created on the
 * server (so it carries the right user), then Paddle.js shows it. When it
 * completes, the page reloads with the transaction id to show the credits.
 */
export function PaddleBuyButton({
  label,
  token,
  environment,
  email,
}: {
  label: string;
  token: string;
  environment: "sandbox" | "production";
  email: string;
}) {
  const router = useRouter();
  const paddle = useRef<Paddle | null>(null);
  const transactionId = useRef<string | null>(null);
  const [ready, setReady] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    initializePaddle({
      environment,
      token,
      eventCallback: (event) => {
        if (event.name === "checkout.completed" && transactionId.current) {
          paddle.current?.Checkout.close();
          router.replace(`/credits?paddle_txn=${transactionId.current}`);
          router.refresh();
        }
      },
    })
      .then((instance) => {
        if (cancelled || !instance) return;
        paddle.current = instance;
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) toast.error("Couldn't load the checkout.");
      });
    return () => {
      cancelled = true;
    };
  }, [environment, token, router]);

  return (
    <Button
      size="lg"
      disabled={!ready || pending}
      onClick={() =>
        startTransition(async () => {
          const result = await startPaddleCheckout();
          if ("error" in result) {
            toast.error(result.error);
            return;
          }
          transactionId.current = result.transactionId;
          paddle.current?.Checkout.open({
            transactionId: result.transactionId,
            customer: { email },
            settings: { displayMode: "overlay", variant: "one-page" },
          });
        })
      }
    >
      {pending ? "Opening checkout…" : label}
    </Button>
  );
}
