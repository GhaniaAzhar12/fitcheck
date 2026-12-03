import { beforeEach, describe, expect, mock, test } from "bun:test";

// An in-memory stand-in for the analysis_run table, enough for the queue's
// queries, so the claim/retry/lease rules run without Postgres.
type Row = {
  id: string;
  userId: string;
  jobId: string;
  status: "QUEUED" | "RUNNING" | "DONE" | "FAILED";
  attempts: number;
  provider: string;
  ownKey: boolean;
  runAfter: Date;
  lockedUntil: Date | null;
  error: string | null;
  analysisId: string | null;
  progress: unknown;
};
const rows = new Map<string, Row>();

const matches = (row: Row, cond: Record<string, unknown>): boolean =>
  Object.entries(cond).every(([key, want]) => {
    const have = row[key as keyof Row];
    if (want && typeof want === "object" && !(want instanceof Date)) {
      const w = want as { lte?: Date; lt?: Date };
      if (w.lte) return have instanceof Date && have <= w.lte;
      if (w.lt) return have instanceof Date && have < w.lt;
    }
    return have === want;
  });

const fakeDb = {
  analysisRun: {
    async updateMany({
      where,
      data,
    }: {
      where: { id: string; OR: Record<string, unknown>[] };
      data: Record<string, unknown>;
    }) {
      const row = rows.get(where.id);
      if (!row || !where.OR.some((c) => matches(row, c))) return { count: 0 };
      const { attempts, ...rest } = data as {
        attempts?: { increment: number };
      };
      Object.assign(row, rest);
      if (attempts) row.attempts += attempts.increment;
      return { count: 1 };
    },
    async findUniqueOrThrow({ where }: { where: { id: string } }) {
      const row = rows.get(where.id);
      if (!row) throw new Error("missing");
      return { ...row };
    },
    async update({
      where,
      data,
    }: {
      where: { id: string };
      data: Partial<Row>;
    }) {
      const row = rows.get(where.id);
      if (!row) throw new Error("missing");
      Object.assign(row, data);
      return row;
    },
  },
};

// What runAnalysis does on each attempt, set per test.
let outcomes: (() => Promise<{ analysisId: string; score: number }>)[] = [];
let calls = 0;

class FakeAnalysisError extends Error {
  readonly retryable: boolean;
  constructor(message: string, options: { retryable?: boolean } = {}) {
    super(message);
    this.retryable = options.retryable ?? false;
  }
}

mock.module("@/lib/db", () => ({ db: fakeDb }));
mock.module("server-only", () => ({}));
mock.module("@/lib/run-analysis", () => ({
  AnalysisError: FakeAnalysisError,
  runAnalysis: async ({
    onProgress,
  }: {
    onProgress?: (s: unknown, all: unknown[]) => void;
  }) => {
    const outcome = outcomes[calls++] ?? outcomes.at(-1);
    onProgress?.({}, []);
    if (!outcome) throw new Error("no outcome set");
    return outcome();
  },
}));

const { choiceFor, needsWorker, processRun, progressFrom } = await import(
  "./analysis-queue"
);

const fast = { waits: [5, 5], budgetMs: 10_000, minRunMs: 0 };
const busy = () =>
  Promise.reject(
    new FakeAnalysisError("The AI model is busy right now.", {
      retryable: true,
    }),
  );
const ok = () => Promise.resolve({ analysisId: "a1", score: 72 });

function addRun(over: Partial<Row> = {}): Row {
  const row: Row = {
    id: "r1",
    userId: "u1",
    jobId: "j1",
    status: "QUEUED",
    attempts: 0,
    provider: "google",
    ownKey: false,
    runAfter: new Date(Date.now() - 1000),
    lockedUntil: null,
    error: null,
    analysisId: null,
    progress: null,
    ...over,
  };
  rows.set(row.id, row);
  return row;
}

beforeEach(() => {
  rows.clear();
  outcomes = [];
  calls = 0;
});

describe("processRun", () => {
  test("a queued run is claimed, run once and marked done", async () => {
    const run = addRun();
    outcomes = [ok];
    await processRun(run.id, undefined, fast);
    expect(run).toMatchObject({
      status: "DONE",
      attempts: 1,
      analysisId: "a1",
      lockedUntil: null,
    });
    expect(calls).toBe(1);
  });

  test("temporary AI errors are retried, then it succeeds", async () => {
    const run = addRun();
    outcomes = [busy, busy, ok];
    await processRun(run.id, undefined, fast);
    expect(run).toMatchObject({
      status: "DONE",
      attempts: 3,
      analysisId: "a1",
    });
    expect(calls).toBe(3);
  });

  test("gives up after 3 attempts with the last error", async () => {
    const run = addRun();
    outcomes = [busy];
    await processRun(run.id, undefined, fast);
    expect(run).toMatchObject({
      status: "FAILED",
      attempts: 3,
      error: "The AI model is busy right now.",
    });
  });

  test("a real problem (not temporary) fails at once", async () => {
    const run = addRun();
    outcomes = [
      () =>
        Promise.reject(
          new FakeAnalysisError("Finish Set up before analysing a job."),
        ),
    ];
    await processRun(run.id, undefined, fast);
    expect(run).toMatchObject({ status: "FAILED", attempts: 1 });
  });

  test("with too little time left, the retry is handed back to the queue", async () => {
    const run = addRun();
    outcomes = [busy, ok];
    await processRun(run.id, undefined, {
      waits: [5, 5],
      budgetMs: 0,
      minRunMs: 1000,
    });
    expect(run).toMatchObject({
      status: "QUEUED",
      attempts: 1,
      lockedUntil: null,
    });
    expect(run.runAfter.getTime()).toBeGreaterThan(Date.now() - 50);
    // The next status check starts it again and it finishes.
    await new Promise((r) => setTimeout(r, 10));
    await processRun(run.id, undefined, fast);
    expect(run).toMatchObject({ status: "DONE", attempts: 2 });
  });

  test("a run another worker holds is left alone", async () => {
    const run = addRun({
      status: "RUNNING",
      attempts: 1,
      lockedUntil: new Date(Date.now() + 60_000),
    });
    outcomes = [ok];
    await processRun(run.id, undefined, fast);
    expect(calls).toBe(0);
    expect(run.status).toBe("RUNNING");
  });

  test("a running run whose lease expired (server stopped) is taken over", async () => {
    const run = addRun({
      status: "RUNNING",
      attempts: 1,
      lockedUntil: new Date(Date.now() - 1000),
    });
    outcomes = [ok];
    await processRun(run.id, undefined, fast);
    expect(run).toMatchObject({ status: "DONE", attempts: 2 });
  });

  test("two workers at once: only one runs it", async () => {
    const run = addRun();
    outcomes = [
      () =>
        new Promise((r) =>
          setTimeout(() => r({ analysisId: "a1", score: 1 }), 20),
        ),
    ];
    await Promise.all([
      processRun(run.id, undefined, fast),
      processRun(run.id, undefined, fast),
    ]);
    expect(calls).toBe(1);
    expect(run.status).toBe("DONE");
  });
});

describe("helpers", () => {
  test("needsWorker", () => {
    const past = new Date(Date.now() - 1000);
    const future = new Date(Date.now() + 60_000);
    expect(
      needsWorker({ status: "QUEUED", runAfter: past, lockedUntil: null }),
    ).toBe(true);
    expect(
      needsWorker({ status: "QUEUED", runAfter: future, lockedUntil: null }),
    ).toBe(false);
    expect(
      needsWorker({ status: "RUNNING", runAfter: past, lockedUntil: future }),
    ).toBe(false);
    expect(
      needsWorker({ status: "RUNNING", runAfter: past, lockedUntil: past }),
    ).toBe(true);
    expect(
      needsWorker({ status: "DONE", runAfter: past, lockedUntil: null }),
    ).toBe(false);
  });

  test("choiceFor never needs a stored key", () => {
    expect(
      choiceFor({ provider: "google", ownKey: false }, undefined),
    ).toBeUndefined();
    expect(choiceFor({ provider: "google", ownKey: true }, undefined)).toBe(
      "needs-key",
    );
    const key = { provider: "google" as const, apiKey: "k".repeat(30) };
    expect(choiceFor({ provider: "google", ownKey: true }, key)).toBe(key);
    // A key for another provider doesn't count.
    expect(choiceFor({ provider: "anthropic", ownKey: true }, key)).toBe(
      "needs-key",
    );
  });

  test("progressFrom", () => {
    const span = (kind: "model" | "tool", name: string, detail?: string) => ({
      kind,
      name,
      detail,
      step: 1,
      startMs: 0,
      ms: 1,
      ok: true,
    });
    expect(progressFrom([]).stage).toBe("preparing");
    expect(
      progressFrom([
        span("model", "Research step 1", "tool-calls"),
        span("tool", "search_cv", "TypeScript"),
      ]),
    ).toEqual({
      stage: "researching",
      step: 1,
      toolCalls: 1,
      last: 'search_cv "TypeScript"',
    });
    expect(progressFrom([span("model", "Research step 1", "stop")]).stage).toBe(
      "judging",
    );
  });
});
