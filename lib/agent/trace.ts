// A timeline of one analysis: every model call and tool call, when it
// started, how long it took, its tokens and whether it worked. Built from
// the AI SDK's lifecycle callbacks, stored with the analysis, and drawn on
// the job page. Holds timings and short labels only, never prompts or CVs.

export type TraceSpan = {
  kind: "prep" | "model" | "tool";
  /** "Research step 2", "Judge", "search_cv"… */
  name: string;
  /** Agent step, from 1; null outside the research loop. */
  step: number | null;
  /** Milliseconds from the start of the analysis. */
  startMs: number;
  ms: number;
  ok: boolean;
  inputTokens?: number;
  outputTokens?: number;
  /** Short label: a tool's query or path, or why a model call stopped. */
  detail?: string;
};

const short = (value: unknown, max = 60) => {
  const text = typeof value === "string" ? value : JSON.stringify(value ?? "");
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

/** What to show for a tool call: its query or path, not the whole input. */
function toolDetail(input: unknown): string | undefined {
  const i = (input ?? {}) as Record<string, unknown>;
  if (typeof i.query === "string") return short(i.query);
  if (typeof i.path === "string")
    return short(i.repo ? `${i.repo}:${i.path}` : i.path);
  if (typeof i.repo === "string") return short(i.repo);
  return undefined;
}

export type Tracer = ReturnType<typeof createTracer>;

export function createTracer(
  startedAt = Date.now(),
  /** Called as each span ends, e.g. to show live progress. */
  onSpan?: (span: TraceSpan, all: TraceSpan[]) => void,
) {
  const spans: TraceSpan[] = [];
  const record = (span: TraceSpan) => {
    spans.push(span);
    onSpan?.(span, spans);
  };
  const now = () => Date.now() - startedAt;

  /** Times something that isn't an AI SDK call, like preparing CV search. */
  async function time<T>(name: string, fn: () => Promise<T>): Promise<T> {
    const start = now();
    try {
      const result = await fn();
      record({
        kind: "prep",
        name,
        step: null,
        startMs: start,
        ms: now() - start,
        ok: true,
      });
      return result;
    } catch (error) {
      record({
        kind: "prep",
        name,
        step: null,
        startMs: start,
        ms: now() - start,
        ok: false,
      });
      throw error;
    }
  }

  /**
   * Callbacks for one generateText call. `label` names its model calls:
   * the research loop numbers them by step, the judge is one call.
   */
  function callbacks(label: "research" | "judge") {
    let step: number | null = null;
    const modelStarts = new Map<string, number>();
    const toolStarts = new Map<string, number>();
    return {
      onStepStart({ stepNumber }: { stepNumber: number }) {
        step = stepNumber + 1;
      },
      onLanguageModelCallStart({ callId }: { callId: string }) {
        modelStarts.set(callId, now());
      },
      onLanguageModelCallEnd(event: {
        callId: string;
        finishReason: string;
        usage: { inputTokens?: number; outputTokens?: number };
        performance?: { responseTimeMs?: number };
      }) {
        const start = modelStarts.get(event.callId) ?? now();
        record({
          kind: "model",
          name: label === "judge" ? "Judge" : `Research step ${step ?? "?"}`,
          step: label === "judge" ? null : step,
          startMs: start,
          ms: now() - start,
          ok: event.finishReason !== "error",
          inputTokens: event.usage.inputTokens ?? 0,
          outputTokens: event.usage.outputTokens ?? 0,
          detail: event.finishReason,
        });
      },
      onToolExecutionStart({ toolCall }: { toolCall: { toolCallId: string } }) {
        toolStarts.set(toolCall.toolCallId, now());
      },
      onToolExecutionEnd({
        toolCall,
        toolExecutionMs,
        toolOutput,
      }: {
        toolCall: { toolCallId: string; toolName: string; input: unknown };
        toolExecutionMs: number;
        toolOutput: { type: string; output?: unknown };
      }) {
        const start =
          toolStarts.get(toolCall.toolCallId) ?? now() - toolExecutionMs;
        const output = toolOutput.output as Record<string, unknown> | undefined;
        record({
          kind: "tool",
          name: toolCall.toolName,
          step,
          startMs: start,
          ms: Math.round(toolExecutionMs),
          // Tools return { error } instead of throwing, so check for that too.
          ok:
            toolOutput.type === "tool-result" &&
            typeof output?.error !== "string",
          detail: toolDetail(toolCall.input),
        });
      },
    };
  }

  return {
    spans,
    now,
    time,
    callbacks,
    /** Spans in start order. */
    finish: () => [...spans].sort((a, b) => a.startMs - b.startMs),
  };
}

export type TraceSummary = {
  totalMs: number;
  modelMs: number;
  /** Sum of every tool call's time; parallel calls each count. */
  toolMs: number;
  /** Time at least one tool was running: parallel calls overlap. */
  toolBusyMs: number;
  modelCalls: number;
  toolCalls: number;
  failedCalls: number;
  inputTokens: number;
  outputTokens: number;
  slowest: TraceSpan | null;
};

/** Length of the union of spans' time ranges. */
function busyTime(spans: TraceSpan[]): number {
  const ranges = spans
    .map((s) => [s.startMs, s.startMs + s.ms] as const)
    .sort((a, b) => a[0] - b[0]);
  let total = 0;
  let end = Number.NEGATIVE_INFINITY;
  for (const [from, to] of ranges) {
    if (to <= end) continue;
    total += to - Math.max(from, end);
    end = to;
  }
  return total;
}

export function summarizeTrace(spans: TraceSpan[]): TraceSummary {
  const sum = (list: TraceSpan[], f: (s: TraceSpan) => number) =>
    list.reduce((n, s) => n + f(s), 0);
  const models = spans.filter((s) => s.kind === "model");
  const tools = spans.filter((s) => s.kind === "tool");
  return {
    totalMs: spans.length
      ? Math.max(...spans.map((s) => s.startMs + s.ms)) -
        Math.min(...spans.map((s) => s.startMs))
      : 0,
    modelMs: sum(models, (s) => s.ms),
    toolMs: sum(tools, (s) => s.ms),
    toolBusyMs: busyTime(tools),
    modelCalls: models.length,
    toolCalls: tools.length,
    failedCalls: spans.filter((s) => !s.ok).length,
    inputTokens: sum(models, (s) => s.inputTokens ?? 0),
    outputTokens: sum(models, (s) => s.outputTokens ?? 0),
    slowest: spans.reduce<TraceSpan | null>(
      (top, s) => (!top || s.ms > top.ms ? s : top),
      null,
    ),
  };
}

/** Reads a stored trace back; anything malformed is skipped. */
export function readTrace(value: unknown): TraceSpan[] | null {
  if (!Array.isArray(value)) return null;
  return value.filter(
    (s): s is TraceSpan =>
      s &&
      typeof s === "object" &&
      typeof s.name === "string" &&
      typeof s.startMs === "number" &&
      typeof s.ms === "number",
  );
}
