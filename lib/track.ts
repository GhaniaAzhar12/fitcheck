import "server-only";

import { db } from "@/lib/db";

import { cleanProps, type EventName, routePattern } from "./events";

/**
 * Records one product event. Never throws and never delays the caller for
 * long: analytics must not break or slow a feature.
 */
export async function track(event: {
  name: EventName;
  userId?: string | null;
  visitId?: string | null;
  path?: string | null;
  props?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.productEvent.create({
      data: {
        name: event.name,
        userId: event.userId ?? null,
        visitId: event.visitId?.slice(0, 40) ?? null,
        path: event.path ? routePattern(event.path) : null,
        props: cleanProps(event.props),
      },
    });
  } catch (error) {
    console.error(
      "[track]",
      event.name,
      error instanceof Error ? error.message : error,
    );
  }
}
