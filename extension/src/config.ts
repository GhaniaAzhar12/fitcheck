/// <reference types="chrome" />

// Set by scripts/build-extension.ts: the Fitcheck site this build talks to.
declare const __FITCHECK_ORIGIN__: string;

export const ORIGIN = __FITCHECK_ORIGIN__;

/** Pages an extension can never read (browser pages, stores, files). */
export function readable(url: string | undefined): boolean {
  return Boolean(url && /^https?:\/\//i.test(url));
}
