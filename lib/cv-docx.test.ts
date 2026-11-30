import { describe, expect, test } from "bun:test";

import {
  Document,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TabStopType,
  TextRun,
} from "docx";
import { strFromU8, unzipSync } from "fflate";

import {
  applyDocxEdits,
  DocxError,
  diffLines,
  docxParagraphs,
} from "./cv-docx";
import { styleFromDocx } from "./cv-style";

async function sampleCv(): Promise<Uint8Array> {
  const doc = new Document({
    styles: {
      default: { document: { run: { font: "Garamond", size: 22 } } },
    },
    sections: [
      {
        children: [
          new Paragraph({
            alignment: "center",
            children: [
              new TextRun({
                text: "JANE DOE",
                bold: true,
                size: 40,
                color: "1F4E79",
              }),
            ],
          }),
          new Paragraph({
            children: [new TextRun("London · jane@example.com")],
          }),
          new Paragraph({
            children: [
              new TextRun({ text: "EXPERIENCE", color: "1F4E79", size: 28 }),
            ],
          }),
          new Paragraph({
            tabStops: [{ type: TabStopType.RIGHT, position: 9000 }],
            children: [
              new TextRun({ text: "Engineer, Acme", bold: true }),
              new TextRun("\tApr 2022 – Present"),
            ],
          }),
          new Paragraph({
            bullet: { level: 0 },
            children: [new TextRun("Led a 4-person team to rebuild checkout.")],
          }),
          new Paragraph({
            bullet: { level: 0 },
            children: [new TextRun("Cut bundle size by 40%.")],
          }),
          new Paragraph({
            children: [
              new TextRun({ text: "Frontend: ", bold: true }),
              new TextRun("React, Next.js, TypeScript"),
            ],
          }),
          new Table({
            rows: [
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph("Languages")] }),
                  new TableCell({ children: [new Paragraph("English, Urdu")] }),
                ],
              }),
            ],
          }),
          new Paragraph({ children: [] }),
        ],
      },
    ],
  });
  return new Uint8Array(await Packer.toBuffer(doc));
}

const documentXml = (bytes: Uint8Array) =>
  strFromU8(unzipSync(bytes)["word/document.xml"]);

describe("docxParagraphs", () => {
  test("one line per paragraph, tabs and table cells included", async () => {
    expect(docxParagraphs(await sampleCv())).toEqual([
      "JANE DOE",
      "London · jane@example.com",
      "EXPERIENCE",
      "Engineer, Acme\tApr 2022 – Present",
      "Led a 4-person team to rebuild checkout.",
      "Cut bundle size by 40%.",
      "Frontend: React, Next.js, TypeScript",
      "Languages",
      "English, Urdu",
      "",
    ]);
  });

  test("a file that isn't a Word document is refused", () => {
    expect(() => docxParagraphs(new Uint8Array([1, 2, 3]))).toThrow(DocxError);
  });
});

describe("diffLines", () => {
  test("keeps common lines and groups changes", () => {
    expect(diffLines(["a", "b", "c"], ["a", "B", "c", "d"])).toEqual([
      { kind: "same", from: 0, to: "a" },
      { kind: "change", from: [1], to: ["B"] },
      { kind: "same", from: 2, to: "c" },
      { kind: "change", from: [], to: ["d"] },
    ]);
  });
});

describe("applyDocxEdits", () => {
  test("no edits gives back the same text", async () => {
    const cv = await sampleCv();
    const out = applyDocxEdits(cv, docxParagraphs(cv).join("\n"));
    expect(docxParagraphs(out)).toEqual(docxParagraphs(cv));
  });

  test("changes only the words, keeping each run's formatting", async () => {
    const cv = await sampleCv();
    const edited = docxParagraphs(cv)
      .join("\n")
      .replace(
        "React, Next.js, TypeScript",
        "React, Next.js, TypeScript, Tailwind",
      )
      .replace("Apr 2022", "May 2022");
    const out = applyDocxEdits(cv, edited);
    expect(docxParagraphs(out).join("\n")).toBe(edited);
    const xml = documentXml(out);
    // "Frontend: " is still its own bold run, the list a plain run after it.
    expect(xml).toMatch(/<w:b\/>[\s\S]*?Frontend: <\/w:t>/);
    expect(xml).toContain("React, Next.js, TypeScript, Tailwind");
    // The date still sits after a real tab, so it stays right-aligned.
    // (Non-ASCII is written as character codes, which Word reads as-is.)
    expect(xml).toMatch(/<w:tab\/>[\s\S]{0,80}May 2022 &#x2013; Present/);
  });

  test("a new line copies the style of the line above, so a new bullet is a bullet", async () => {
    const cv = await sampleCv();
    const edited = docxParagraphs(cv)
      .join("\n")
      .replace(
        "Cut bundle size by 40%.",
        "Cut bundle size by 40%.\nAdded <Stripe> refunds & webhooks.",
      );
    const out = applyDocxEdits(cv, edited);
    expect(docxParagraphs(out)).toContain("Added <Stripe> refunds & webhooks.");
    const xml = documentXml(out);
    expect(xml).toContain("Added &lt;Stripe&gt; refunds &amp; webhooks.");
    const bullets = xml.match(/<w:numPr>/g) ?? [];
    expect(bullets.length).toBe(3);
  });

  test("removed lines remove paragraphs, but a table cell keeps one", async () => {
    const cv = await sampleCv();
    const edited = docxParagraphs(cv)
      .join("\n")
      .replace("Cut bundle size by 40%.\n", "")
      .replace("Languages\n", "");
    const out = applyDocxEdits(cv, edited);
    const paras = docxParagraphs(out);
    expect(paras).not.toContain("Cut bundle size by 40%.");
    // The cell's paragraph was emptied, not removed: Word needs it.
    expect(paras).toContain("");
    expect(documentXml(out).match(/<w:tc>/g)?.length).toBe(2);
  });

  test("keeps blank paragraphs at the ends that the editor trims", async () => {
    const cv = await sampleCv();
    const trimmed = docxParagraphs(cv).join("\n").trim();
    const out = applyDocxEdits(cv, trimmed);
    expect(docxParagraphs(out)).toEqual(docxParagraphs(cv));
  });

  test("typed tabs become real tabs", async () => {
    const cv = await sampleCv();
    const edited = docxParagraphs(cv)
      .join("\n")
      .replace("Languages", "Languages\tSpoken");
    expect(documentXml(applyDocxEdits(cv, edited))).toMatch(
      /Languages<\/w:t><w:tab\/><w:t xml:space="preserve">Spoken/,
    );
  });
});

describe("styleFromDocx", () => {
  test("reads the font, sizes, accent and centred name", async () => {
    expect(styleFromDocx(await sampleCv())).toEqual({
      font: "Garamond",
      serif: true,
      nameSize: 20,
      headingSize: 14,
      bodySize: 11,
      accent: "#1f4e79",
      centered: true,
    });
  });
});
