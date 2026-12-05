"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

type Provider = "google" | "github";

const LABEL: Record<Provider, string> = {
  google: "Google",
  github: "GitHub",
};

/**
 * One button per sign-in provider; the first is the main one. The server
 * decides which are on (lib/auth.ts signInProviders).
 */
export function SignInButton({
  className,
  providers = ["github"],
}: {
  className?: string;
  providers?: Provider[];
} = {}) {
  const [pending, setPending] = useState<Provider | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function signIn(provider: Provider) {
    setPending(provider);
    setError(null);
    const { error } = await authClient.signIn.social({
      provider,
      callbackURL: "/dashboard",
    });
    // On success the browser is already on its way to the provider.
    if (error) {
      setError(
        error.message ??
          `Couldn't start ${LABEL[provider]} sign-in. Try again.`,
      );
      setPending(null);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <div className="flex flex-wrap gap-2">
        {providers.map((provider, i) => (
          <Button
            key={provider}
            size="lg"
            variant={i === 0 ? "default" : "outline"}
            onClick={() => signIn(provider)}
            disabled={pending !== null}
            // Same size for every provider; only the colour marks the first.
            className={className}
          >
            {pending === provider
              ? `Opening ${LABEL[provider]}…`
              : `${providers.length > 1 ? "Continue" : "Sign in"} with ${LABEL[provider]}`}
          </Button>
        ))}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
