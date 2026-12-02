import { ImageResponse } from "next/og";

import { VERDICT_LABEL } from "@/lib/share";
import { findSharedReport } from "@/lib/shared-report";

// The preview card LinkedIn, X and chat apps show for a shared report.

export const alt = "A Fitcheck fit report: score, verdict and evidence";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const C = {
  paper: "#f6f7f9",
  ink: "#16202a",
  muted: "#556270",
  border: "#dde3ea",
  highlight: "#ffe45c",
  met: "#1d7350",
  partial: "#8f5d0e",
  gap: "#b8382a",
};

const VERDICT_COLOR = { apply: C.met, plan: C.partial, skip: C.gap } as const;

/** Schibsted Grotesk, the site's font, as TTF (what the renderer reads). */
let fonts: Promise<
  { name: string; data: ArrayBuffer; weight: 400 | 600 | 700 }[]
> | null = null;
function loadFonts() {
  fonts ??= Promise.all(
    ([400, 600, 700] as const).map(async (weight) => {
      // No browser user agent, so Google Fonts answers with TTF, not WOFF2.
      const css = await fetch(
        `https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@${weight}`,
      ).then((r) => r.text());
      const url = css.match(/src: url\((.+?)\)/)?.[1];
      if (!url) throw new Error("font url not found");
      const data = await fetch(url).then((r) => r.arrayBuffer());
      return { name: "Schibsted Grotesk", data, weight };
    }),
  ).catch(() => {
    fonts = null; // try again next time; render with the default font now
    return [];
  });
  return fonts;
}

export default async function Image({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const [report, fontData] = await Promise.all([
    findSharedReport((await params).token),
    loadFonts(),
  ]);

  const fonts = fontData.length ? fontData : undefined;

  // Revoked or unknown link: a plain brand card, never an empty score.
  if (!report) {
    return new ImageResponse(
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 24,
          background: C.paper,
          color: C.ink,
          padding: "0 96px",
          fontFamily: "Schibsted Grotesk",
        }}
      >
        <div style={{ fontSize: 40, fontWeight: 600 }}>Fitcheck</div>
        <div
          style={{
            fontSize: 72,
            fontWeight: 600,
            lineHeight: 1.05,
            letterSpacing: -2,
          }}
        >
          Find out if you fit the job before you apply.
        </div>
      </div>,
      { ...size, fonts },
    );
  }

  const title = report.job.title;
  const company = report.job.company;
  const verdict = report.verdict;

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: C.paper,
        color: C.ink,
        padding: "64px 72px",
        fontFamily: "Schibsted Grotesk",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: 10,
            background: C.highlight,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M5.5 12.6 L10 17 L18.5 7.5"
              fill="none"
              stroke={C.ink}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <div style={{ fontSize: 34, fontWeight: 600, letterSpacing: -0.5 }}>
          Fitcheck
        </div>
        <div style={{ fontSize: 26, color: C.muted, marginLeft: 12 }}>
          Fit report
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "flex-end", gap: 48 }}>
        <div
          style={{ display: "flex", flexDirection: "column", flex: 1, gap: 12 }}
        >
          <div
            style={{
              fontSize: title.length > 40 ? 54 : 64,
              fontWeight: 600,
              lineHeight: 1.05,
              letterSpacing: -1.5,
            }}
          >
            {title.slice(0, 80)}
          </div>
          {company ? (
            <div style={{ fontSize: 32, color: C.muted }}>
              {`at ${company.slice(0, 50)}`}
            </div>
          ) : null}
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: 14,
          }}
        >
          <div style={{ display: "flex", alignItems: "baseline" }}>
            <span
              style={{
                fontSize: 150,
                fontWeight: 700,
                lineHeight: 1,
                letterSpacing: -4,
              }}
            >
              {report.score ?? "–"}
            </span>
            <span style={{ fontSize: 40, color: C.muted }}>/100</span>
          </div>
          {verdict ? (
            <div
              style={{
                fontSize: 30,
                fontWeight: 600,
                color: VERDICT_COLOR[verdict],
                border: `2px solid ${VERDICT_COLOR[verdict]}`,
                borderRadius: 12,
                padding: "6px 18px",
              }}
            >
              {VERDICT_LABEL[verdict]}
            </div>
          ) : null}
        </div>
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderTop: `2px solid ${C.border}`,
          paddingTop: 28,
          fontSize: 28,
        }}
      >
        <div style={{ display: "flex", gap: 40 }}>
          {(
            [
              ["proven", report.counts.met ?? 0, C.met],
              ["partly", report.counts.partial ?? 0, C.partial],
              ["gaps", report.counts.gap ?? 0, C.gap],
            ] as const
          ).map(([label, n, color]) => (
            // Coloured dots, not ✓/✗: the font has no such glyphs.
            <div
              key={label}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                color,
                fontWeight: 600,
              }}
            >
              <div
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 9,
                  background: color,
                }}
              />
              <div>{`${n} ${label}`}</div>
            </div>
          ))}
        </div>
        <div style={{ color: C.muted }}>Every claim names its source</div>
      </div>
    </div>,
    { ...size, fonts },
  );
}
