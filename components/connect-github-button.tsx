"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

/** Adds GitHub to an account that signed in another way (e.g. Google). */
export function ConnectGitHubButton() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function connect() {
    setPending(true);
    setError(null);
    const { error } = await authClient.linkSocial({
      provider: "github",
      callbackURL: "/onboarding?step=2",
    });
    if (error) {
      setError(error.message ?? "Couldn't connect GitHub. Try again.");
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <Button type="button" onClick={connect} disabled={pending}>
        {pending ? "Opening GitHub…" : "Connect GitHub"}
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
