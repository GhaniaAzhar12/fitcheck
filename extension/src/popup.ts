/// <reference types="chrome" />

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

// The toolbar popup: reads the job on the current tab (only now, because
// the person clicked), shows what it found, and opens it in Fitcheck.

const MIN_CHARS = 200;

const FROM: Record<PickedFrom, string> = {
  selection: "your selection",
  site: "the job description",
  block: "the main text block",
  page: "the whole page",
};

const $ = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;

function show(state: "loading" | "error" | "ready") {
  for (const id of ["loading", "error", "ready"]) $(id).hidden = id !== state;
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

async function main() {
  $("site").textContent = `to ${new URL(ORIGIN).host}`;
  const tab = await currentTab();
  if (!tab?.id || !readable(tab.url)) {
    fail("Open a job post first. Fitcheck can't read browser pages or files.");
    return;
  }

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
  show("ready");

  $("send").addEventListener("click", async () => {
    await chrome.tabs.create({
      url: buildImportUrl(ORIGIN, read, "extension"),
      index: tab.index + 1,
    });
    window.close();
  });
}

main().catch(() => fail("Something went wrong. Try again."));
