// OpenTelemetry options for every AI SDK call. Tracing tools get timings,
// token counts and model names, never the prompts or answers: those hold
// people's CVs and job posts. Only used when an OTLP endpoint is set
// (instrumentation.ts); otherwise nothing is collected.

export function telemetry(functionId: string) {
  return { functionId, recordInputs: false, recordOutputs: false } as const;
}
