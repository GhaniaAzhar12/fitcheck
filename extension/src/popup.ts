/// <reference types="chrome" />

import type { LookupJob, LookupResult } from "../../lib/extension-lookup";
import { jobUrlFingerprint } from "../../lib/job-url";
import {
  buildImportUrl,
  GENERIC_SELECTOR,
  MAX_IMPORT_CHARS,
  type PageRead,
  type PickedFrom,
  readJobPage,
  SITE_SELECTORS,
} from "../../lib/page-reader";
import { ORIGIN, readable } from "./config";

// The toolbar popup. Only once the person clicks it: asks Fitcheck whether
// this job is already saved (by a fingerprint of its link) and shows the
// fit if so; otherwise reads the job on the tab, shows what it found, and
// opens it in Fitcheck.

const MIN_CHARS = 200;
const LOOKUP_TIMEOUT_MS = 4_000;

const FROM: Record<PickedFrom, string> = {
  selection: "your selection",
  site: "the job description",
  block: "the main text block",
  page: "the whole page",
};

const VERDICT: Record<NonNullable<LookupJob["verdict"]>, string> = {
  apply: "Apply",
  plan: "Apply with a plan",
  skip: "Skip",
};

const STATES = ["loading", "error", "ready", "saved"] as const;

const $ = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;

function show(state: (typeof STATES)[number]) {
  for (const id of STATES) $(id).hidden = id !== state;
}

function fail(message: string) {
  $("error-text").textContent = message;
  show("error");
}

async function currentTab(): Promise<chrome.tabs.Tab | undefined> {
  // Test builds can point at a tab: ?tab=<id>.
  const forced = Number(new URLSearchParams(location.search).get("tab"));
  if (forced) return chrome.tabs.get(forced);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

/** Is this job saved? null when Fitcheck can't be reached in time. */
async function lookup(url: string): Promise<LookupResult | null> {
  const fingerprint = await jobUrlFingerprint(url);
  if (!fingerprint) return null;
  try {
    const response = await fetch(`${ORIGIN}/api/extension/lookup`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fingerprint }),
      signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
    });
    return response.ok ? ((await response.json()) as LookupResult) : null;
  } catch {
    return null;
  }
}

function open(url: string, tab: chrome.tabs.Tab) {
  return async () => {
    await chrome.tabs.create({ url, index: tab.index + 1 });
    window.close();
  };
}

function showSaved(job: LookupJob, tab: chrome.tabs.Tab) {
  $("saved-title").textContent = job.title;
  $("saved-company").textContent = job.company ?? "";
  $("saved-company").hidden = !job.company;
  $("saved-score").textContent =
    job.score === null ? "Not analysed yet" : `${job.score}/100`;
  const verdict = $("saved-verdict");
  verdict.hidden = !job.verdict;
  if (job.verdict) {
    verdict.textContent = VERDICT[job.verdict];
    verdict.className = `pill ${job.verdict}`;
  }
  $("open").textContent =
    job.score === null ? "Open and analyse" : "Open the report";
  $("open").addEventListener("click", open(`${ORIGIN}/jobs/${job.id}`, tab));
  show("saved");
}

async function main() {
  // Dev builds say where they send jobs; the store build doesn't need to.
  const host = new URL(ORIGIN).host;
  if (host.startsWith("localhost")) $("site").textContent = `dev: ${host}`;
  const tab = await currentTab();
  if (!tab?.id || !tab.url || !readable(tab.url)) {
    fail("Open a job post first. Fitcheck can't read browser pages or files.");
    return;
  }

  const saved = await lookup(tab.url);
  if (saved?.job) {
    showSaved(saved.job, tab);
    return;
  }
  // Signed out (not just offline): say why saved jobs aren't shown.
  $("signin").hidden = saved?.signedIn !== false;

  let read: PageRead;
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: readJobPage,
      args: [SITE_SELECTORS, GENERIC_SELECTOR, MAX_IMPORT_CHARS],
    });
    read = result.result as PageRead;
  } catch {
    fail(
      "This page can't be read. Some sites block extensions: copy the job text and paste it into Fitcheck instead.",
    );
    return;
  }

  const body = read.text.slice(read.title.length).trim();
  if (body.length < MIN_CHARS) {
    fail(
      "There isn't enough text on this page. Select the job description, then open Fitcheck again.",
    );
    return;
  }

  $("job-title").textContent = read.title || new URL(read.url).host;
  $("job-host").textContent = new URL(read.url).host;
  $("found").textContent =
    `${body.length.toLocaleString("en-GB")} characters from ${FROM[read.picked]}`;
  $("preview").textContent = body.slice(0, 280);
  // A whole page carries menus and footers; say how to get a cleaner read.
  $("hint").hidden = read.picked === "selection" || read.picked === "site";
  $("send").addEventListener(
    "click",
    open(buildImportUrl(ORIGIN, read, "extension"), tab),
  );
  show("ready");
}

main().catch(() => fail("Something went wrong. Try again."));
