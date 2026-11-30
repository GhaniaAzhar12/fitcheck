import { headers } from "next/headers";
import { z } from "zod";

import { auth } from "@/lib/auth";
import { CLIENT_EVENTS, type EventName } from "@/lib/events";
import { track } from "@/lib/track";

const Body = z.object({
  name: z.string(),
  visitId: z.string().min(8).max(40),
  path: z.string().max(300),
});

/**
 * Page views from the browser (sent with sendBeacon). Only names in
 * CLIENT_EVENTS are accepted; everything else is logged on the server.
 */
export async function POST(request: Request) {
  const text = await request.text();
  if (text.length > 1_000) return new Response(null, { status: 413 });
  let parsed: z.infer<typeof Body>;
  try {
    parsed = Body.parse(JSON.parse(text));
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!CLIENT_EVENTS.includes(parsed.name as EventName)) {
    return new Response(null, { status: 400 });
  }
  const session = await auth.api.getSession({ headers: await headers() });
  await track({
    name: parsed.name as EventName,
    userId: session?.user.id,
    visitId: parsed.visitId,
    path: parsed.path,
  });
  return new Response(null, { status: 204 });
}
