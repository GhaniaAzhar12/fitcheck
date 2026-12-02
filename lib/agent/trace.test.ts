import { describe, expect, test } from "bun:test";

import { telemetry } from "../telemetry";
import {
  createTracer,
  readTrace,
  summarizeTrace,
  type TraceSpan,
} from "./trace";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("createTracer", () => {
  test("records model and tool calls from the SDK callbacks", async () => {
    const tracer = createTracer();
    const cb = tracer.callbacks("research");
    cb.onStepStart({ stepNumber: 0 });
    cb.onLanguageModelCallStart({ callId: "m1" });
    await sleep(5);
    cb.onLanguageModelCallEnd({
      callId: "m1",
      finishReason: "tool-calls",
      usage: { inputTokens: 900, outputTokens: 150 },
    });
    cb.onToolExecutionStart({ toolCall: { toolCallId: "t1" } });
    cb.onToolExecutionEnd({
      toolCall: {
        toolCallId: "t1",
        toolName: "search_cv",
        input: { query: "React" },
      },
      toolExecutionMs: 12.6,
      toolOutput: { type: "tool-result", output: { matches: [] } },
    });
    cb.onToolExecutionEnd({
      toolCall: {
        toolCallId: "t2",
        toolName: "read_file",
        input: { repo: "jane/shop", path: "README.md" },
      },
      toolExecutionMs: 3,
      // Tools return { error } instead of throwing: still a failure.
      toolOutput: { type: "tool-result", output: { error: "Not found" } },
    });

    const spans = tracer.finish();
    expect(spans[0]).toMatchObject({
      kind: "model",
      name: "Research step 1",
      step: 1,
      inputTokens: 900,
      outputTokens: 150,
      detail: "tool-calls",
      ok: true,
    });
    expect(spans[0].ms).toBeGreaterThanOrEqual(4);
    expect(spans.find((s) => s.name === "search_cv")).toMatchObject({
      kind: "tool",
      step: 1,
      ms: 13,
      ok: true,
      detail: "React",
    });
    expect(spans.find((s) => s.name === "read_file")).toMatchObject({
      ok: false,
      detail: "jane/shop:README.md",
    });
  });

  test("the judge is one named call outside the steps", () => {
    const tracer = createTracer();
    const cb = tracer.callbacks("judge");
    cb.onLanguageModelCallStart({ callId: "j" });
    cb.onLanguageModelCallEnd({ callId: "j", finishReason: "stop", usage: {} });
    expect(tracer.finish()[0]).toMatchObject({
      name: "Judge",
      step: null,
      inputTokens: 0,
    });
  });

  test("time() records setup work, failures included", async () => {
    const tracer = createTracer();
    await tracer.time("Prepare CV search", async () => "ok");
    await expect(
      tracer.time("Broken step", async () => {
        throw new Error("no");
      }),
    ).rejects.toThrow("no");
    expect(tracer.finish().map((s) => [s.kind, s.name, s.ok])).toEqual([
      ["prep", "Prepare CV search", true],
      ["prep", "Broken step", false],
    ]);
  });
});

describe("summarizeTrace", () => {
  const span = (
    kind: TraceSpan["kind"],
    startMs: number,
    ms: number,
    extra: Partial<TraceSpan> = {},
  ): TraceSpan => ({
    kind,
    name: kind,
    step: 1,
    startMs,
    ms,
    ok: true,
    ...extra,
  });

  test("tool time counts overlapping calls once", () => {
    const s = summarizeTrace([
      span("model", 0, 1000, { inputTokens: 500, outputTokens: 50 }),
      span("tool", 1000, 2000),
      span("tool", 1000, 3000),
      span("tool", 1500, 500),
      span("tool", 5000, 1000),
      span("model", 6000, 2000, {
        inputTokens: 800,
        outputTokens: 100,
        ok: false,
      }),
    ]);
    expect(s.totalMs).toBe(8000);
    expect(s.toolMs).toBe(6500);
    expect(s.toolBusyMs).toBe(4000);
    expect(s.modelMs).toBe(3000);
    expect([s.inputTokens, s.outputTokens, s.failedCalls]).toEqual([
      1300, 150, 1,
    ]);
    expect(s.slowest?.ms).toBe(3000);
  });

  test("an empty trace is all zeros", () => {
    expect(summarizeTrace([])).toMatchObject({
      totalMs: 0,
      toolBusyMs: 0,
      slowest: null,
    });
  });
});

describe("readTrace and telemetry", () => {
  test("readTrace skips malformed spans", () => {
    expect(readTrace(null)).toBeNull();
    expect(
      readTrace([{ name: "ok", startMs: 0, ms: 1 }, { name: 3 }, null]),
    ).toHaveLength(1);
  });

  test("telemetry never records prompts or answers", () => {
    expect(telemetry("judge-evidence")).toEqual({
      functionId: "judge-evidence",
      recordInputs: false,
      recordOutputs: false,
    });
  });
});
