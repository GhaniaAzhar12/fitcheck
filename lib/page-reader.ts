// Finding the job description on a job site's page. Shared by the
// bookmarklet (as text inside its javascript: URL) and the browser
// extension (readJobPage, run in the tab with chrome.scripting).

/** Characters of job text sent to Fitcheck (keeps the import URL a sane size). */
export const MAX_IMPORT_CHARS = 20_000;

/** Where specific sites put the job description. Checked first, in order. */
export const SITE_SELECTORS = [
  "#jobDescriptionText", // Indeed
  ".jobs-description__content", // LinkedIn
  ".jobs-box__html-content", // LinkedIn
  "#job-details", // LinkedIn
  '[class*="JobDetails_jobDescription"]', // Glassdoor
  '[data-ui="job-description"]', // Workable
];

/**
 * Likely containers on any other site. The one with the most text wins:
 * the job description is almost always the biggest block on the page,
 * while the first <article> is often a "related jobs" sidebar.
 */
export const GENERIC_SELECTOR =
  '[class*="description" i],[id*="description" i],[class*="job-detail" i],article,main,[role="main"]';

/** Where the text came from, so the extension can say so. */
export type PickedFrom = "selection" | "site" | "block" | "page";

export type PageRead = {
  url: string;
  title: string;
  text: string;
  picked: PickedFrom;
};

/**
 * Reads the job from the current page: the selection if there's a real
 * one, else a known site's description, else the biggest likely block,
 * else the whole page.
 *
 * Runs inside the job site's tab. chrome.scripting sends this function as
 * source text, so it must not use anything outside its own body.
 */
export function readJobPage(
  siteSelectors: string[],
  genericSelector: string,
  maxChars: number,
): PageRead {
  const size = (el: Element | null) =>
    el instanceof HTMLElement ? el.innerText.trim().length : 0;
  const selection = String(window.getSelection() ?? "").trim();
  let picked: PickedFrom = "page";
  let body = "";

  if (selection.length > 200) {
    picked = "selection";
    body = selection;
  } else {
    for (const selector of siteSelectors) {
      const el = document.querySelector(selector);
      if (el instanceof HTMLElement && size(el) > 200) {
        picked = "site";
        body = el.innerText;
        break;
      }
    }
    if (!body) {
      let best: HTMLElement | null = null;
      for (const el of document.querySelectorAll(genericSelector))
        if (el instanceof HTMLElement && size(el) > size(best)) best = el;
      if (best && size(best) > 300) {
        picked = "block";
        body = best.innerText;
      } else {
        body = document.body?.innerText ?? "";
      }
    }
  }

  const title = document.title.trim().slice(0, 300);
  const text = body.replace(/\n{3,}/g, "\n\n").trim();
  return {
    url: location.href,
    title,
    text: (title ? `${title}\n\n${text}` : text).slice(0, maxChars),
    picked,
  };
}

/**
 * The Fitcheck link that opens a read job in the New job form. The job
 * rides in the #fragment, which browsers never send to a server.
 */
export function buildImportUrl(
  origin: string,
  read: Pick<PageRead, "url" | "title" | "text">,
  from: "bookmarklet" | "extension",
): string {
  const payload = {
    v: 1,
    url: read.url,
    title: read.title.slice(0, 300),
    text: read.text.slice(0, MAX_IMPORT_CHARS),
    from,
  };
  return `${origin}/jobs/import#${encodeURIComponent(JSON.stringify(payload))}`;
}
