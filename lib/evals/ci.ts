import { appendFileSync } from "node:fs";

// Helpers that keep model evals honest in CI: a model that is briefly
// overloaded or rate-limited shouldn't fail the build as if quality dropped,
// and when something does fail, the reason should be on the run page.

export const IN_CI = Boolean(process.env.GITHUB_ACTIONS);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Runs `fn`, retrying after each wait if it throws. The SDK already retries
 * quickly; these waits are long enough for a rate limit or an overloaded
 * free-tier model to recover.
 */
export async function withRetries<T>(
  fn: () => Promise<T>,
  {
    waits = [15_000, 45_000],
    label = "call",
  }: { waits?: number[]; label?: string } = {},
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (attempt >= waits.length) throw error;
      const message = error instanceof Error ? error.message : String(error);
      console.log(
        `    retrying ${label} in ${waits[attempt] / 1000}s (${message.slice(0, 80)})`,
      );
      await sleep(waits[attempt]);
    }
  }
}

/** A short gap between cases in CI, to stay under per-minute limits. */
export async function pace(ms = 4_000): Promise<void> {
  if (IN_CI) await sleep(ms);
}

// GitHub turns these lines into annotations on the run page.
const clean = (s: string) =>
  s.replace(/%/g, "%25").replace(/\r?\n/g, "%0A").slice(0, 900);

export function annotate(
  level: "error" | "warning" | "notice",
  title: string,
  message: string,
): void {
  if (IN_CI) console.log(`::${level} title=${clean(title)}::${clean(message)}`);
}

/** Adds markdown to the run's summary page. */
export function stepSummary(markdown: string): void {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) appendFileSync(file, `${markdown}\n`);
}
