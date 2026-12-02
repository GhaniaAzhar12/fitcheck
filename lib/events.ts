// First-party product analytics: a few named events in our own database.
// No cookies, no IP address, no browser fingerprint, no third party. The
// other tables already record sign-ups, CVs, jobs, analyses and tailoring,
// so events only cover what they don't: visits, downloads, job sources.

export const EVENT_NAMES = [
  "page_view",
  "job_added",
  "download",
  "feedback_sent",
  "share_created",
  "share_stopped",
] as const;
export type EventName = (typeof EVENT_NAMES)[number];

/** Only these may be sent from the browser; the rest are logged by the server. */
export const CLIENT_EVENTS: readonly EventName[] = ["page_view"];

// A cuid (Prisma ids) or a long hex/uuid in a path is an id, never content
// worth keeping: "/jobs/cmx3ajx8z0000itxk8ak156nu" → "/jobs/[id]".
const ID_SEGMENT = /^(c[a-z0-9]{20,30}|[0-9a-f-]{16,})$/i;

/** A route pattern safe to store: no ids, no query string, short. */
export function routePattern(path: string): string {
  const clean = path.split(/[?#]/)[0] || "/";
  const parts = clean
    .split("/")
    .map((part) => (ID_SEGMENT.test(part) ? "[id]" : part));
  // A shared report's token is its only key: never store it.
  if (parts[1] === "r" && parts[2]) parts[2] = "[token]";
  return (parts.join("/") || "/").slice(0, 120);
}

/** Props are small and flat: short strings, numbers and booleans only. */
export function cleanProps(
  props: Record<string, unknown> | undefined,
): Record<string, string | number | boolean> | undefined {
  if (!props) return undefined;
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(props).slice(0, 10)) {
    if (!/^[a-z][a-zA-Z0-9_]{0,30}$/.test(key)) continue;
    if (typeof value === "string") out[key] = value.slice(0, 60);
    else if (typeof value === "number" && Number.isFinite(value))
      out[key] = value;
    else if (typeof value === "boolean") out[key] = value;
  }
  return Object.keys(out).length ? out : undefined;
}
