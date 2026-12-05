import "server-only";

import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";

import { db } from "@/lib/db";

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/** Google sign-in is on when its client id and secret are set. */
export function googleEnabled(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
  );
}

/** Sign-in buttons to show, most familiar first. */
export function signInProviders(): Provider[] {
  return googleEnabled() ? ["google", "github"] : ["github"];
}
export type Provider = "google" | "github";

// BETTER_AUTH_SECRET and BETTER_AUTH_URL are read from the environment.
export const auth = betterAuth({
  appName: "Fitcheck",
  database: prismaAdapter(db, { provider: "postgresql" }),
  socialProviders: {
    github: {
      clientId: required("GITHUB_CLIENT_ID"),
      clientSecret: required("GITHUB_CLIENT_SECRET"),
      // Signing out of Fitcheck doesn't sign you out of GitHub, which would
      // otherwise log you straight back in. This shows GitHub's account
      // picker every time, so you can switch accounts.
      prompt: "select_account",
    },
    // Optional: sign-in for people without GitHub. Off until both are set.
    ...(googleEnabled()
      ? {
          google: {
            clientId: required("GOOGLE_CLIENT_ID"),
            clientSecret: required("GOOGLE_CLIENT_SECRET"),
            prompt: "select_account" as const,
          },
        }
      : {}),
  },
  account: {
    accountLinking: {
      enabled: true,
      // Both check the email address is the person's, so signing in with
      // either one reaches the same account, and a Google user can connect
      // GitHub later for code evidence.
      trustedProviders: ["google", "github"],
    },
  },
  // "Delete my account" on the dashboard. Every table with personal data
  // cascades from the user; product events stay for the counts, without
  // the user's id. Needs a sign-in from the last day (Better Auth's freshAge).
  user: {
    deleteUser: {
      enabled: true,
      beforeDelete: async (user) => {
        await db.productEvent.updateMany({
          where: { userId: user.id },
          data: { userId: null },
        });
      },
    },
  },
  // Must stay last: lets server actions set auth cookies.
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
