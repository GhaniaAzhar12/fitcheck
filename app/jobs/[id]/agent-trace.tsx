import { summarizeTrace, type TraceSpan } from "@/lib/agent/trace";
import { cn } from "@/lib/utils";

const KIND = {
  prep: { label: "Setup", bar: "bg-muted-foreground/50" },
  model: { label: "Model", bar: "bg-foreground/80" },
  tool: { label: "Tool", bar: "bg-met/70" },
} as const;

const sec = (ms: number) =>
  ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`;
const n = (x: number) => x.toLocaleString("en-GB");

/**
 * A waterfall of one analysis: each row is a model or tool call, placed by
 * when it started and sized by how long it took. Parallel tool calls line
 * up under each other, so slow steps stand out.
 */
export function AgentTrace({ spans }: { spans: TraceSpan[] }) {
  if (!spans.length) return null;
  const s = summarizeTrace(spans);
  const start = Math.min(...spans.map((x) => x.startMs));
  const total = Math.max(1, s.totalMs);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">
        {sec(s.totalMs)} in all · model {sec(s.modelMs)} over {s.modelCalls}{" "}
        call{s.modelCalls === 1 ? "" : "s"} · tools running {sec(s.toolBusyMs)}{" "}
        ({s.toolCalls} call{s.toolCalls === 1 ? "" : "s"}, many in parallel) ·{" "}
        {n(s.inputTokens)} tokens in / {n(s.outputTokens)} out
        {s.failedCalls ? (
          <span className="text-destructive"> · {s.failedCalls} failed</span>
        ) : null}
        {s.slowest
          ? ` · slowest: ${s.slowest.name} (${sec(s.slowest.ms)})`
          : ""}
      </p>

      <ol className="flex flex-col gap-1" aria-label="Timeline of the analysis">
        {spans.map((span, i) => {
          const left = ((span.startMs - start) / total) * 100;
          const width = Math.max(0.6, (span.ms / total) * 100);
          return (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: spans can repeat
              key={i}
              className="grid grid-cols-1 gap-x-3 gap-y-0.5 text-xs sm:grid-cols-[minmax(0,15rem)_1fr]"
            >
              <div className="flex min-w-0 items-baseline gap-1.5">
                <span
                  className={cn(
                    "shrink-0 font-medium",
                    !span.ok && "text-destructive",
                  )}
                >
                  {span.ok ? "" : "✗ "}
                  {span.name}
                </span>
                <span className="truncate font-mono text-muted-foreground">
                  {span.kind === "model"
                    ? `${n(span.inputTokens ?? 0)}→${n(span.outputTokens ?? 0)} tok`
                    : (span.detail ?? "")}
                </span>
              </div>
              <div className="relative h-4 rounded-sm bg-muted/60">
                <div
                  className={cn(
                    "absolute inset-y-0.5 rounded-sm",
                    span.ok ? KIND[span.kind].bar : "bg-destructive/70",
                  )}
                  style={{ left: `${left}%`, width: `${width}%` }}
                  title={`${KIND[span.kind].label} · starts ${sec(span.startMs - start)} · ${sec(span.ms)}`}
                />
                <span
                  className="absolute top-1/2 -translate-y-1/2 pl-1 text-[10px] tabular-nums text-muted-foreground"
                  style={{ left: `${Math.min(left + width, 88)}%` }}
                >
                  {sec(span.ms)}
                </span>
              </div>
            </li>
          );
        })}
      </ol>

      <p className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        {Object.values(KIND).map((k) => (
          <span key={k.label} className="flex items-center gap-1.5">
            <span className={cn("inline-block size-2.5 rounded-sm", k.bar)} />
            {k.label}
          </span>
        ))}
      </p>
    </div>
  );
}
