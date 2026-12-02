// OpenTelemetry export, off unless OTEL_EXPORTER_OTLP_ENDPOINT is set.
// When on, every AI SDK call (research, judge, report, tailoring, embeddings)
// becomes spans in any OTLP backend: Langfuse, Honeycomb, Grafana, Jaeger.
// Prompts and answers are never recorded (lib/telemetry.ts). The in-app
// trace on each analysis (lib/agent/trace.ts) works without any of this.

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (!process.env.OTEL_EXPORTER_OTLP_ENDPOINT) return;

  const [{ registerOTel }, { registerTelemetry }, { OpenTelemetry }] =
    await Promise.all([
      import("@vercel/otel"),
      import("ai"),
      import("@ai-sdk/otel"),
    ]);
  registerOTel({ serviceName: process.env.OTEL_SERVICE_NAME ?? "fitcheck" });
  registerTelemetry(new OpenTelemetry({ agentSpanName: "functionId" }));
}
