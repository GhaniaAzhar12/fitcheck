"use client";

import { usePathname } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { sendFeedback } from "@/app/feedback-actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

const KINDS = [
  { value: "IDEA", label: "Idea" },
  { value: "PROBLEM", label: "Something's wrong" },
  { value: "PRAISE", label: "Something I like" },
] as const;

export function FeedbackButton({ className }: { className?: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<(typeof KINDS)[number]["value"]>("IDEA");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, startSending] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startSending(async () => {
      const result = await sendFeedback({ kind, message, path: pathname });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setOpen(false);
      setMessage("");
      setKind("IDEA");
      toast.success("Thanks, your feedback was sent.");
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <button
            type="button"
            className={cn(
              "rounded-md px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground",
              className,
            )}
          />
        }
      >
        Feedback
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Send feedback</DialogTitle>
            <DialogDescription>
              What would make Fitcheck more useful? It goes straight to the
              person who builds it.
            </DialogDescription>
          </DialogHeader>

          <fieldset className="flex flex-wrap gap-2">
            <legend className="sr-only">What kind of feedback</legend>
            {KINDS.map((k) => (
              <label
                key={k.value}
                className={cn(
                  "cursor-pointer rounded-full border px-3 py-1 text-sm has-focus-visible:ring-2 has-focus-visible:ring-ring",
                  kind === k.value
                    ? "border-foreground bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <input
                  type="radio"
                  name="kind"
                  value={k.value}
                  checked={kind === k.value}
                  onChange={() => setKind(k.value)}
                  className="sr-only"
                />
                {k.label}
              </label>
            ))}
          </fieldset>

          <label htmlFor="feedback-message" className="sr-only">
            Your feedback
          </label>
          <Textarea
            id="feedback-message"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={
              kind === "PROBLEM"
                ? "What happened, and what did you expect?"
                : "Tell us in a sentence or two."
            }
            maxLength={2_000}
            className="min-h-28"
            disabled={sending}
          />
          <p className="-mt-2 text-xs text-muted-foreground">
            Sent with your account and the page you're on, nothing else.
          </p>

          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="submit"
              disabled={sending || message.trim().length < 3}
            >
              {sending ? "Sending…" : "Send feedback"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
