import { describe, expect, test } from "bun:test";

import { PDFDocument, rgb, StandardFonts } from "pdf-lib";

import { familyName, readCvStyle, styleFromPdf } from "./cv-style";
import { cvFingerprint } from "./cv-text";
import { cvLook, tailoredCvPdf } from "./tailored-cv";

async function samplePdf() {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const times = await pdf.embedFont(StandardFonts.TimesRoman);
  const bold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const name = "Jane Doe";
  const width = bold.widthOfTextAtSize(name, 22);
  page.drawText(name, {
    x: (595 - width) / 2,
    y: 780,
    size: 22,
    font: bold,
    color: rgb(0.12, 0.31, 0.47),
  });
  page.drawText("EXPERIENCE", { x: 50, y: 740, size: 13, font: bold });
  for (let i = 0; i < 8; i++) {
    page.drawText("Built and shipped features for a client team.", {
      x: 50,
      y: 720 - i * 14,
      size: 10.5,
      font: times,
    });
  }
  return pdf.save();
}

describe("styleFromPdf", () => {
  test("reads font, sizes, accent colour and a centred name", async () => {
    expect(await styleFromPdf(await samplePdf())).toEqual({
      font: "Times",
      serif: true,
      nameSize: 22,
      headingSize: 13,
      bodySize: 10.5,
      accent: "#1f4f78",
      centered: true,
    });
  });
});

describe("helpers", () => {
  test("familyName strips subset tags and weights", () => {
    expect(familyName("/ABCDEF+Calibri-Bold")).toBe("Calibri");
    expect(familyName("TimesNewRomanPSMT")).toBe("Times New Roman");
    expect(familyName("ArialMT")).toBe("Arial");
  });

  test("readCvStyle rejects bad data", () => {
    expect(readCvStyle(null)).toBeNull();
    expect(readCvStyle({ font: 3 })).toBeNull();
  });

  test("cvFingerprint changes when the CV does", () => {
    expect(cvFingerprint("a\nb")).toBe(cvFingerprint("a\nb"));
    expect(cvFingerprint("a\nb")).not.toBe(cvFingerprint("a\nc"));
  });

  test("cvLook keeps sizes sensible", () => {
    const look = cvLook({
      font: "Arial",
      serif: false,
      nameSize: 60,
      headingSize: 4,
      bodySize: 7,
      accent: "#1f4e79",
      centered: true,
    });
    expect(look).toMatchObject({
      name: 28,
      body: 9,
      heading: 9,
      accent: "1f4e79",
    });
    expect(cvLook(null)).toMatchObject({
      font: "Calibri",
      serif: false,
      body: 10,
    });
  });
});

describe("styled downloads", () => {
  test("a serif CV with an accent comes out serif, centred and in that colour", async () => {
    const style = await styleFromPdf(await samplePdf());
    const out = await tailoredCvPdf(
      "Jane Doe\nLondon\n\nEXPERIENCE\n• Built a thing.",
      style,
    );
    const back = await styleFromPdf(out);
    expect(back.serif).toBe(true);
    expect(back.centered).toBe(true);
    expect(back.accent).toBe(style.accent);
    expect(back.nameSize).toBe(22);
  });
});
