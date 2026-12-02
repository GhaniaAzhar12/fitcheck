"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

import { shareReport, stopSharing } from "./share-actions";

export function ShareButton({
  analysisId,
  initialToken,
}: {
  analysisId: string;
  initialToken: string | null;
}) {
  const [token, setToken] = useState(initialToken);
  const [error, setError] = useState<string | null>(null);
  const [confirmStop, setConfirmStop] = useState(false);
  const [pending, start] = useTransition();
  const url =
    token && typeof window !== "undefined"
      ? `${window.location.origin}/r/${token}`
      : token
        ? `/r/${token}`
        : null;

  function run(action: typeof shareReport, after?: (t: string | null) => void) {
    setError(null);
    start(async () => {
      const result = await action(analysisId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setToken(result.token);
      setConfirmStop(false);
      after?.(result.token);
    });
  }

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      setError("Couldn't copy. Select the link and copy it yourself.");
    }
  }

  return (
    <Dialog onOpenChange={() => setConfirmStop(false)}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        {token ? "Shared · manage link" : "Share report"}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share this fit report</DialogTitle>
          <DialogDescription>
            Anyone with the link can read it. Search engines are asked not to
            list it.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-lg border p-3">
            <p className="font-medium">People will see</p>
            <ul className="mt-1 list-disc pl-4 text-muted-foreground">
              <li>The job title and company</li>
              <li>The score and verdict</li>
              <li>The written report, without the pitch</li>
              <li>Each requirement's proof and source</li>
            </ul>
          </div>
          <div className="rounded-lg border p-3">
            <p className="font-medium">They won't see</p>
            <ul className="mt-1 list-disc pl-4 text-muted-foreground">
              <li>Your name or email</li>
              <li>Your CV</li>
              <li>Your tailored CV or cover letter</li>
              <li>Your other jobs</li>
            </ul>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          The proof lines quote your CV and name the repo files they came from,
          so read the evidence before you share.
        </p>

        {url ? (
          <div className="flex flex-col gap-2">
            <label htmlFor="share-url" className="text-sm font-medium">
              Your link
            </label>
            <div className="flex gap-2">
              <input
                id="share-url"
                readOnly
                value={url}
                onFocus={(e) => e.currentTarget.select()}
                className="min-w-0 flex-1 rounded-md border bg-muted/40 px-3 py-2 font-mono text-xs"
              />
              <Button type="button" size="sm" onClick={copy}>
                Copy
              </Button>
            </div>
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({
                variant: "link",
                size: "sm",
                className: "w-fit px-0",
              })}
            >
              Open the shared page
            </a>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <DialogFooter>
          {token ? (
            confirmStop ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground">
                  The link will stop working for everyone.
                </span>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={pending}
                  onClick={() =>
                    run(stopSharing, () => toast.success("Sharing stopped"))
                  }
                >
                  {pending ? "Stopping…" : "Stop sharing"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setConfirmStop(false)}
                >
                  Keep it
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={() => setConfirmStop(true)}
              >
                Stop sharing
              </Button>
            )
          ) : (
            <Button
              type="button"
              disabled={pending}
              onClick={() => run(shareReport)}
            >
              {pending ? "Creating…" : "Create link"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
