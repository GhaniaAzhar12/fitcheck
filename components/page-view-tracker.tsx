"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

const KEY = "fitcheck.visit";

/** A random id for this tab's visit. Gone when the tab closes; no cookie. */
function visitId(): string | null {
  try {
    let id = sessionStorage.getItem(KEY);
    if (!id) {
      id = crypto.randomUUID();
      sessionStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

/** Sends one page view per route change. Skips automated browsers. */
export function PageViewTracker() {
  const pathname = usePathname();
  useEffect(() => {
    if (!pathname || navigator.webdriver) return;
    const id = visitId();
    if (!id) return;
    const body = JSON.stringify({
      name: "page_view",
      visitId: id,
      path: pathname,
    });
    const sent = navigator.sendBeacon?.(
      "/api/events",
      new Blob([body], { type: "application/json" }),
    );
    if (!sent) {
      fetch("/api/events", { method: "POST", body, keepalive: true }).catch(
        () => {},
      );
    }
  }, [pathname]);
  return null;
}
