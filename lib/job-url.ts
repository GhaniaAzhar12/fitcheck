// Makes two links to the same job post compare equal, so re-adding a job
// opens the saved one instead of creating a duplicate.

const TRACKING =
  /^(utm_\w+|ref|refs|source|src|gh_src|lever-source|trk|trkInfo|fbclid|gclid|mc_cid|mc_eid)$/i;

export function normalizeJobUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  url.hash = "";
  url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const query = url.searchParams.toString();
  return `${url.protocol}//${url.host}${path}${query ? `?${query}` : ""}`;
}

/**
 * A SHA-256 fingerprint of a job link, after normalizing it. The extension
 * sends this instead of the link, to ask whether the job is already saved.
 * Works in browsers and on the server (Web Crypto).
 */
export async function jobUrlFingerprint(raw: string): Promise<string | null> {
  const url = normalizeJobUrl(raw);
  if (!url) return null;
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(url),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
