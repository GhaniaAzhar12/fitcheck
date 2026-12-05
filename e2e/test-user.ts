// Creates or deletes the throwaway user the end-to-end tests sign in as.
// Runs under Bun (Prisma's generated client is ES modules, which
// Playwright's loader can't import):
//   bun e2e/test-user.ts setup | teardown

import "dotenv/config";

import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import { PrismaPg } from "@prisma/adapter-pg";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { testUtils } from "better-auth/plugins";

import { PrismaClient } from "../lib/generated/prisma/client";
import {
  AUTH_FILE,
  DELETE_AUTH_FILE,
  DELETE_USER,
  SAVED_JOB,
  TEST_USER,
} from "./constants";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is not set");
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

/** Deleting the user also removes its profile, sessions, jobs and credits. */
const deleteUser = () =>
  db.user.deleteMany({ where: { id: { in: [TEST_USER.id, DELETE_USER.id] } } });

async function setup() {
  await deleteUser(); // left over from a run that crashed
  await db.user.create({ data: { ...TEST_USER, emailVerified: true } });
  await db.user.create({ data: { ...DELETE_USER, emailVerified: true } });
  await db.profile.create({
    data: { userId: DELETE_USER.id, cvText: "Leaver CV", cvOnly: true },
  });
  // A finished Set up, so the dashboard doesn't send it to onboarding.
  await db.profile.create({
    data: {
      userId: TEST_USER.id,
      cvText:
        "E2E Tester. Full-stack engineer, 4 years with React, Next.js and TypeScript.",
      cvFileName: "e2e-cv.pdf",
      cvPages: 1,
      repos: ["e2e-tester/demo-shop"],
    },
  });

  // A saved, analysed job, so the extension can show its fit.
  await db.job.create({
    data: {
      userId: TEST_USER.id,
      url: SAVED_JOB.url,
      rawText: `${SAVED_JOB.title} at ${SAVED_JOB.company}`,
      extracted: {
        title: SAVED_JOB.title,
        company: SAVED_JOB.company,
        seniority: "mid",
        remote: "remote",
        location: null,
        minYearsExperience: null,
        salary: null,
        mustHave: ["TypeScript"],
        niceToHave: [],
        stack: ["TypeScript"],
      },
      analyses: {
        create: {
          status: "DONE",
          score: SAVED_JOB.score,
          evidence: [],
          provider: "e2e",
          model: "none",
          ms: 0,
        },
      },
    },
  });

  // A test-only Better Auth instance with the app's database and secret, so
  // the app accepts its session cookie. lib/auth.ts never has testUtils.
  const auth = betterAuth({
    baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3005",
    database: prismaAdapter(db, { provider: "postgresql" }),
    plugins: [testUtils()],
  });
  const ctx = await auth.$context;
  const cookies = await ctx.test.getCookies({
    userId: TEST_USER.id,
    domain: "localhost",
  });

  await mkdir(dirname(AUTH_FILE), { recursive: true });
  await writeFile(AUTH_FILE, JSON.stringify({ cookies, origins: [] }));
  const leaverCookies = await ctx.test.getCookies({
    userId: DELETE_USER.id,
    domain: "localhost",
  });
  await writeFile(
    DELETE_AUTH_FILE,
    JSON.stringify({ cookies: leaverCookies, origins: [] }),
  );
}

async function teardown() {
  await deleteUser();
  await rm(AUTH_FILE, { force: true });
  await rm(DELETE_AUTH_FILE, { force: true });
}

const command = process.argv[2];
try {
  if (command === "setup") await setup();
  else if (command === "teardown") await teardown();
  else throw new Error("Usage: bun e2e/test-user.ts setup | teardown");
} finally {
  await db.$disconnect();
}
