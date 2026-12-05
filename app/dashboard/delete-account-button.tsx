"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";

const CONFIRM = "delete";

/** Deletes the account and everything in it. Better Auth requires a recent sign-in. */
export function DeleteAccountButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function confirm() {
    setError(null);
    setPending(true);
    const { error } = await authClient.deleteUser();
    if (error) {
      setPending(false);
      // Sessions older than a day must sign in again first.
      setError(
        error.status === 400 || error.status === 401 || error.status === 403
          ? "For safety, sign out and sign in again, then delete your account."
          : "Couldn't delete your account. Try again.",
      );
      return;
    }
    toast.success("Your account and everything in it was deleted.");
    router.push("/");
    router.refresh();
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        setOpen(next);
        setTyped("");
        setError(null);
      }}
    >
      <AlertDialogTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground hover:text-destructive"
          />
        }
      >
        Delete my account
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete your account?</AlertDialogTitle>
          <AlertDialogDescription>
            Your CV, chosen repos, saved jobs, analyses, reports, tailored text,
            share links and credits are deleted, and Fitcheck forgets your
            GitHub or Google sign-in. This can't be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <label
          htmlFor="confirm-delete"
          className="flex flex-col gap-1.5 text-sm"
        >
          <span>
            Type <strong>{CONFIRM}</strong> to confirm
          </span>
          <Input
            id="confirm-delete"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            disabled={pending}
          />
        </label>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={confirm}
            disabled={pending || typed.trim().toLowerCase() !== CONFIRM}
          >
            {pending ? "Deleting…" : "Delete my account"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
