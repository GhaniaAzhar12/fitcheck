import "server-only";

import { db } from "@/lib/db";

/** Emails allowed to see /insights, from ADMIN_EMAILS (comma-separated). */
export function isAdmin(email: string | null | undefined): boolean {
  if (!email) return false;
  const allowed = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return allowed.includes(email.toLowerCase());
}

export type FunnelStep = { label: string; people: number };

export type Insights = {
  days: number;
  visits: number;
  pageViews: number;
  funnel: FunnelStep[];
  jobsBySource: { source: string; count: number }[];
  analyses: { done: number; failed: number };
  downloads: { what: string; format: string; count: number }[];
  topPages: { path: string; views: number }[];
  dailyVisits: { day: string; visits: number }[];
  feedback: {
    id: string;
    kind: string;
    message: string;
    path: string | null;
    createdAt: Date;
    user: string;
  }[];
};

const distinct = (ids: (string | null)[]) =>
  new Set(ids.filter((id): id is string => Boolean(id))).size;

/**
 * Product numbers for the last `days` days. The funnel counts people who
 * did each step in the period, from the tables that already record it.
 */
export async function getInsights(days = 30): Promise<Insights> {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const inPeriod = { createdAt: { gte: since } };

  const [
    views,
    signUps,
    cvUploads,
    jobs,
    analyses,
    tailored,
    downloads,
    jobEvents,
    feedback,
  ] = await Promise.all([
    db.productEvent.findMany({
      where: { name: "page_view", ...inPeriod },
      select: { visitId: true, path: true, createdAt: true },
    }),
    db.user.count({ where: inPeriod }),
    db.profile.findMany({
      where: { cvText: { not: null }, updatedAt: { gte: since } },
      select: { userId: true },
    }),
    db.job.findMany({ where: inPeriod, select: { userId: true } }),
    db.analysis.findMany({
      where: inPeriod,
      select: { status: true, job: { select: { userId: true } } },
    }),
    db.usageEvent.findMany({
      where: { kind: "TAILOR", ok: true, ...inPeriod },
      select: { userId: true },
    }),
    db.productEvent.findMany({
      where: { name: "download", ...inPeriod },
      select: { userId: true, props: true },
    }),
    db.productEvent.findMany({
      where: { name: "job_added", ...inPeriod },
      select: { props: true },
    }),
    db.feedback.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        kind: true,
        message: true,
        path: true,
        createdAt: true,
        user: { select: { name: true, email: true } },
      },
    }),
  ]);

  const done = analyses.filter((a) => a.status === "DONE");

  const count = <T>(items: T[], key: (item: T) => string) => {
    const map = new Map<string, number>();
    for (const item of items) map.set(key(item), (map.get(key(item)) ?? 0) + 1);
    return map;
  };
  const prop = (props: unknown, name: string) =>
    String((props as Record<string, unknown> | null)?.[name] ?? "unknown");

  const visitsByDay = new Map<string, Set<string>>();
  for (const v of views) {
    const day = v.createdAt.toISOString().slice(0, 10);
    if (!visitsByDay.has(day)) visitsByDay.set(day, new Set());
    if (v.visitId) visitsByDay.get(day)?.add(v.visitId);
  }
  const dailyVisits: { day: string; visits: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(Date.now() - i * 86_400_000)
      .toISOString()
      .slice(0, 10);
    dailyVisits.push({ day, visits: visitsByDay.get(day)?.size ?? 0 });
  }

  return {
    days,
    visits: distinct(views.map((v) => v.visitId)),
    pageViews: views.length,
    funnel: [
      { label: "Visited", people: distinct(views.map((v) => v.visitId)) },
      { label: "Signed up", people: signUps },
      {
        label: "Uploaded a CV",
        people: distinct(cvUploads.map((p) => p.userId)),
      },
      { label: "Added a job", people: distinct(jobs.map((j) => j.userId)) },
      {
        label: "Got a fit analysis",
        people: distinct(done.map((a) => a.job.userId)),
      },
      {
        label: "Tailored an application",
        people: distinct(tailored.map((t) => t.userId)),
      },
      {
        label: "Downloaded a CV or letter",
        people: distinct(downloads.map((d) => d.userId)),
      },
    ],
    jobsBySource: [...count(jobEvents, (e) => prop(e.props, "source"))]
      .map(([source, n]) => ({ source, count: n }))
      .sort((a, b) => b.count - a.count),
    analyses: { done: done.length, failed: analyses.length - done.length },
    downloads: [
      ...count(
        downloads,
        (d) => `${prop(d.props, "what")}|${prop(d.props, "format")}`,
      ),
    ]
      .map(([key, n]) => {
        const [what, format] = key.split("|");
        return { what, format, count: n };
      })
      .sort((a, b) => b.count - a.count),
    topPages: [...count(views, (v) => v.path ?? "unknown")]
      .map(([path, n]) => ({ path, views: n }))
      .sort((a, b) => b.views - a.views)
      .slice(0, 10),
    dailyVisits,
    feedback: feedback.map((f) => ({
      id: f.id,
      kind: f.kind,
      message: f.message,
      path: f.path,
      createdAt: f.createdAt,
      user: f.user.name || f.user.email,
    })),
  };
}
