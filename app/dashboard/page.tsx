import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { SignOutButton } from "@/components/sign-out-button";
import { CardSkeleton, TrackerSkeleton } from "@/components/skeletons";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { db } from "@/lib/db";
import { isOnboarded } from "@/lib/onboarding";
import { requireSession } from "@/lib/session";
import { DeleteAccountButton } from "./delete-account-button";
import { TrackerTable } from "./tracker-table";

export const metadata: Metadata = { title: "Dashboard · Fitcheck" };

export default function DashboardPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-12">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <div className="flex gap-2">
          <Link href="/rank" className={buttonVariants({ variant: "outline" })}>
            Rank jobs
          </Link>
          <Link href="/jobs/new" className={buttonVariants()}>
            + New job
          </Link>
        </div>
      </div>
      <Suspense fallback={<UserCardSkeleton />}>
        <UserCard />
      </Suspense>
      <Suspense fallback={<TrackerSkeleton />}>
        <TrackerTable />
      </Suspense>
      <div className="flex justify-end gap-2 border-t pt-4">
        <Link
          href="/privacy"
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          Privacy
        </Link>
        <DeleteAccountButton />
      </div>
    </main>
  );
}

async function UserCard() {
  const { user } = await requireSession();

  // New users set up their CV and repos before anything else.
  const profile = await db.profile.findUnique({
    where: { userId: user.id },
    select: { cvText: true, repos: true, cvOnly: true },
  });
  if (!isOnboarded(profile)) redirect("/onboarding");
  const repoCount = profile?.repos.length ?? 0;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center gap-4">
        {user.image ? (
          <Image
            src={user.image}
            alt=""
            width={48}
            height={48}
            className="rounded-full"
          />
        ) : null}
        {/* Wraps the buttons to their own line on phones. */}
        <div className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
          <CardTitle>Hi, {user.name}</CardTitle>
          <CardDescription className="[overflow-wrap:anywhere]">
            {user.email} ·{" "}
            {repoCount
              ? `${repoCount} evidence repo${repoCount === 1 ? "" : "s"}`
              : "CV only"}
          </CardDescription>
        </div>
        <div className="flex gap-2">
          <Link
            href="/onboarding?step=1"
            className={buttonVariants({ variant: "ghost" })}
          >
            Set up
          </Link>
          <SignOutButton />
        </div>
      </CardHeader>
    </Card>
  );
}

function UserCardSkeleton() {
  return <CardSkeleton lines={1} />;
}
