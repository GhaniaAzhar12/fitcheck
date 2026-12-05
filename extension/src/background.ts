/// <reference types="chrome" />

import { buildImportUrl } from "../../lib/page-reader";
import { ORIGIN, readable } from "./config";

// Right-click a selection → "Send selection to Fitcheck". The click itself
// grants access to that one tab (activeTab), so no site permissions.

const MENU_ID = "send-selection";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: MENU_ID,
    title: "Send selection to Fitcheck",
    contexts: ["selection"],
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID || !tab?.id || !readable(tab.url)) return;
  // The menu's own selectionText loses line breaks, so read it from the page.
  let text = info.selectionText ?? "";
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => String(window.getSelection() ?? "").trim(),
    });
    if (typeof result?.result === "string" && result.result)
      text = result.result;
  } catch {
    // Keep the menu's flattened text.
  }
  const title = (tab.title ?? "").trim();
  await chrome.tabs.create({
    url: buildImportUrl(
      ORIGIN,
      {
        url: tab.url ?? "",
        title,
        text: title ? `${title}\n\n${text}` : text,
      },
      "extension",
    ),
    index: tab.index + 1,
  });
});
