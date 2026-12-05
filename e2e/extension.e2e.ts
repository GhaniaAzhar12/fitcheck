import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  type BrowserContext,
  chromium,
  expect,
  type Page,
  test,
} from "@playwright/test";

import {
  GENERIC_SELECTOR,
  MAX_IMPORT_CHARS,
  readJobPage,
  SITE_SELECTORS,
} from "../lib/page-reader";
import { AUTH_FILE, SAVED_JOB } from "./constants";

// The browser extension, loaded for real into Chromium. The test build
// talks to the dev server and may read its pages, so the popup can be
// driven without a click on the toolbar (which tests can't make).

const ORIGIN = "http://localhost:3005";
const JOB_URL = `${ORIGIN}/__fixtures/indeed-job`;
const DESCRIPTION = `Frontend Engineer, Northwind Labs (remote, UK).

You'll build our customer dashboard in React and TypeScript, with a small team that ships every week.

Must have:
- 3+ years with React
- TypeScript in production
- Accessible, tested UI

Nice to have: Playwright, design systems.`;

const jobPage = (
  description: string,
) => `<!doctype html><html><head><title>Frontend Engineer - Northwind Labs</title></head><body>
<nav>Home · Find jobs · Company reviews · Sign in</nav>
<aside><article><h2>Related jobs</h2><p>${"Backend Engineer at Coldharbour. Senior Go role with Kafka. ".repeat(12)}</p></article></aside>
<div id="jobDescriptionText">${description.replace(/\n/g, "<br>")}</div>
<footer>Cookies · Privacy · Terms</footer></body></html>`;

test.describe("page reader", () => {
  const read = (page: Page) =>
    page.evaluate(
      ([fn, s, g, m]) =>
        // Same as the extension: the function is sent as source text.
        new Function(`return (${fn})(...arguments)`)(s, g, m),
      [
        readJobPage.toString(),
        SITE_SELECTORS,
        GENERIC_SELECTOR,
        MAX_IMPORT_CHARS,
      ] as const,
    );

  test("takes a known site's description, not the related jobs", async ({
    page,
  }) => {
    await page.setContent(jobPage(DESCRIPTION));
    const result = await read(page);
    expect(result.picked).toBe("site");
    expect(result.text).toContain("3+ years with React");
    expect(result.text).not.toContain("Related jobs");
    expect(result.text.startsWith("Frontend Engineer - Northwind Labs")).toBe(
      true,
    );
  });

  test("a selection wins, and an unknown site gets its biggest block", async ({
    page,
  }) => {
    await page.setContent(
      `<title>Careers</title><main><section class="job-description">${DESCRIPTION.replace(/\n/g, "<br>").repeat(2)}</section></main><aside><article>Short teaser</article></aside>`,
    );
    expect((await read(page)).picked).toBe("block");

    await page.evaluate(() => {
      const range = document.createRange();
      range.selectNodeContents(document.querySelector("section") as Node);
      getSelection()?.addRange(range);
    });
    expect((await read(page)).picked).toBe("selection");
  });
});

test.describe("browser extension", () => {
  let context: BrowserContext;
  let extensionId: string;
  let profile: string;

  test.beforeAll(async () => {
    execFileSync("bun", ["scripts/build-extension.ts", "--test"]);
    const dist = join(process.cwd(), "extension", "dist-test");
    profile = mkdtempSync(join(tmpdir(), "fitcheck-ext-"));
    context = await chromium.launchPersistentContext(profile, {
      channel: "chromium",
      args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
    });
    // Signed in as the throwaway test user.
    const state = JSON.parse(readFileSync(AUTH_FILE, "utf8"));
    await context.addCookies(state.cookies);
    await context.route(JOB_URL, (route) =>
      route.fulfill({ contentType: "text/html", body: jobPage(DESCRIPTION) }),
    );
    // Saved by the test user, with tracking added as a job board would.
    await context.route(`${SAVED_JOB.url}?utm_source=feed`, (route) =>
      route.fulfill({ contentType: "text/html", body: jobPage(DESCRIPTION) }),
    );
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent("serviceworker"));
    extensionId = new URL(worker.url()).host;
  });

  test.afterAll(async () => {
    await context?.close();
    rmSync(profile, { recursive: true, force: true });
  });

  /** The popup, pointed at the tab showing this page. */
  async function popupFor(url: string) {
    const page = await context.newPage();
    await page.goto(url);
    const popup = await context.newPage();
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    await popup.goto(popupUrl);
    const tabId = await popup.evaluate(
      async (u) => (await chrome.tabs.query({ url: u }))[0]?.id,
      url,
    );
    await popup.goto(`${popupUrl}?tab=${tabId}`);
    return popup;
  }

  test("asks only for Fitcheck's own site in the real build", () => {
    execFileSync("bun", ["scripts/build-extension.ts"]);
    const manifest = JSON.parse(
      readFileSync("extension/dist/manifest.json", "utf8"),
    );
    expect(manifest.permissions.sort()).toEqual([
      "activeTab",
      "contextMenus",
      "scripting",
    ]);
    // Its own site, to look up saved jobs. Never job sites.
    expect(manifest.host_permissions).toEqual([
      "https://fitcheck-psi-three.vercel.app/*",
    ]);
    expect(manifest.content_scripts).toBeUndefined();
  });

  test("the popup shows the job and opens it in Fitcheck, filled in", async () => {
    const popup = await popupFor(JOB_URL);

    await expect(popup.locator("#job-title")).toHaveText(
      "Frontend Engineer - Northwind Labs",
    );
    await expect(popup.locator("#found")).toContainText(
      "characters from the job description",
    );
    await expect(popup.locator("#preview")).not.toContainText("Related jobs");

    const opened = context.waitForEvent("page");
    await popup.getByRole("button", { name: "Send to Fitcheck" }).click();
    const fitcheck = await opened;

    await expect(fitcheck).toHaveURL(`${ORIGIN}/jobs/new`);
    await expect(fitcheck.locator('input[name="url"]')).toHaveValue(JOB_URL);
    const text = fitcheck.locator('textarea[name="text"]');
    await expect(text).toContainText("3+ years with React");
    await expect(text).not.toContainText("Related jobs");
    await expect(fitcheck.locator('input[name="source"]')).toHaveValue(
      "extension",
    );
  });

  test("a job you've saved shows its fit instead, and opens the report", async () => {
    const popup = await popupFor(`${SAVED_JOB.url}?utm_source=feed`);
    await expect(popup.getByText("Already in your Fitcheck")).toBeVisible();
    await expect(popup.locator("#saved-title")).toHaveText(SAVED_JOB.title);
    await expect(popup.locator("#saved-score")).toHaveText(
      `${SAVED_JOB.score}/100`,
    );
    await expect(popup.locator("#saved-verdict")).toHaveText("Apply");

    const opened = context.waitForEvent("page");
    await popup.getByRole("button", { name: "Open the report" }).click();
    const report = await opened;
    await expect(report).toHaveURL(new RegExp(`${ORIGIN}/jobs/\\w+$`));
    await expect(
      report.getByText(SAVED_JOB.title, { exact: true }).first(),
    ).toBeVisible();
  });

  test("signed out, it still sends the job and says why saved jobs are hidden", async () => {
    await context.clearCookies();
    const popup = await popupFor(`${SAVED_JOB.url}?utm_source=feed`);
    await expect(popup.locator("#signin")).toBeVisible();
    await expect(
      popup.getByRole("button", { name: "Send to Fitcheck" }),
    ).toBeVisible();
    const state = JSON.parse(readFileSync(AUTH_FILE, "utf8"));
    await context.addCookies(state.cookies);
  });

  test("a browser page gets a plain message, not an error", async () => {
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    // The popup's own tab is a chrome-extension:// page.
    await expect(popup.getByRole("alert")).toContainText(
      "Open a job post first",
    );
  });
});
