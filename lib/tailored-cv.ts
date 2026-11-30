import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  TabStopType,
  TextRun,
} from "docx";
import {
  PDFDocument,
  type PDFFont,
  type PDFPage,
  rgb,
  StandardFonts,
} from "pdf-lib";

import type { CvStyle } from "./cv-style";
import { type CvBlock, cvBlocks } from "./cv-text";
import { documentFileName, drawable, wrapText } from "./pdf-text";

// Turns the person's edited CV (plain text) into a PDF or Word file with a
// simple one-column layout: name, contact line, section headings with a
// rule, roles with the date on the right, and bullets. When the uploaded
// CV's look is known (lib/cv-style.ts), the layout takes its font, sizes,
// accent colour and centred header, so it reads like the person's own CV.

type Look = {
  serif: boolean;
  /** For Word, which uses the font installed on the reader's computer. */
  font: string;
  body: number;
  name: number;
  heading: number;
  /** "rrggbb", no hash */
  accent: string | null;
  centered: boolean;
};

const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));

export function cvLook(style: CvStyle | null): Look {
  const body = clamp(style?.bodySize ?? 10, 9, 12);
  return {
    serif: style?.serif ?? false,
    font: style?.font ?? "Calibri",
    body,
    name: clamp(style?.nameSize ?? 18, 14, 28),
    heading: clamp(style?.headingSize ?? 11, body, 16),
    accent: style?.accent?.replace("#", "") ?? null,
    centered: style?.centered ?? false,
  };
}

function hexToRgb(hex: string) {
  const n = Number.parseInt(hex, 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

export function cvFileName(
  company: string | null,
  jobTitle: string,
  ext: "pdf" | "docx",
): string {
  return documentFileName("CV", company, jobTitle, ext);
}

function nameOf(blocks: CvBlock[]): string {
  const name = blocks.find((b) => b.kind === "name");
  return name && "text" in name ? name.text : "CV";
}

// ---------- PDF ----------

const PAGE = { width: 595.28, height: 841.89 }; // A4 in points
const MARGIN = 50;
const GREY = rgb(0.35, 0.35, 0.35);
const BLACK = rgb(0, 0, 0);

export async function tailoredCvPdf(
  text: string,
  style: CvStyle | null = null,
): Promise<Uint8Array> {
  const look = cvLook(style);
  const BODY = look.body;
  const LEADING = Math.round(BODY * 1.35 * 10) / 10;
  const accent = look.accent ? hexToRgb(look.accent) : BLACK;
  const blocks = cvBlocks(text);
  const pdf = await PDFDocument.create();
  pdf.setTitle(`CV: ${nameOf(blocks)}`);
  pdf.setAuthor(nameOf(blocks));
  // PDFs can only use built-in fonts here, so pick the closest kind.
  const regular = await pdf.embedFont(
    look.serif ? StandardFonts.TimesRoman : StandardFonts.Helvetica,
  );
  const bold = await pdf.embedFont(
    look.serif ? StandardFonts.TimesRomanBold : StandardFonts.HelveticaBold,
  );
  const width = PAGE.width - MARGIN * 2;

  let page: PDFPage = pdf.addPage([PAGE.width, PAGE.height]);
  let y = PAGE.height - MARGIN;
  const room = (needed: number) => {
    if (y - needed < MARGIN) {
      page = pdf.addPage([PAGE.width, PAGE.height]);
      y = PAGE.height - MARGIN;
    }
  };
  const lines = (
    value: string,
    {
      font = regular,
      size = BODY,
      indent = 0,
      maxWidth = width - indent,
      color = BLACK,
      leading = LEADING,
      center = false,
    }: {
      font?: PDFFont;
      size?: number;
      indent?: number;
      maxWidth?: number;
      color?: ReturnType<typeof rgb>;
      leading?: number;
      center?: boolean;
    } = {},
  ) => {
    for (const line of wrapText(drawable(value, font), font, size, maxWidth)) {
      room(leading);
      const x = center
        ? MARGIN + (width - font.widthOfTextAtSize(line, size)) / 2
        : MARGIN + indent;
      page.drawText(line, { x, y, size, font, color });
      y -= leading;
    }
  };

  for (const block of blocks) {
    switch (block.kind) {
      case "name":
        lines(block.text, {
          font: bold,
          size: look.name,
          leading: look.name * 1.3,
          color: accent,
          center: look.centered,
        });
        break;
      case "contact":
        lines(block.text, {
          size: BODY - 0.5,
          color: GREY,
          leading: LEADING - 0.5,
          center: look.centered,
        });
        break;
      case "heading":
        y -= 8;
        room(LEADING * 3);
        lines(block.text, {
          font: bold,
          size: look.heading,
          leading: 5,
          color: accent,
        });
        page.drawLine({
          start: { x: MARGIN, y },
          end: { x: MARGIN + width, y },
          thickness: 0.6,
          color: look.accent ? accent : GREY,
        });
        y -= 13;
        break;
      case "role": {
        const date = drawable(block.date, regular);
        const dateWidth = regular.widthOfTextAtSize(date, BODY);
        room(LEADING * 2);
        y -= 2;
        page.drawText(date, {
          x: MARGIN + width - dateWidth,
          y,
          size: BODY,
          font: regular,
          color: GREY,
        });
        lines(block.text, { font: bold, maxWidth: width - dateWidth - 12 });
        break;
      }
      case "bullet": {
        const indent = 12;
        const wrapped = wrapText(
          drawable(block.text, regular),
          regular,
          BODY,
          width - indent,
        );
        room(LEADING);
        page.drawText("•", { x: MARGIN + 2, y, size: BODY, font: regular });
        for (const line of wrapped) {
          room(LEADING);
          page.drawText(line, {
            x: MARGIN + indent,
            y,
            size: BODY,
            font: regular,
          });
          y -= LEADING;
        }
        break;
      }
      case "text":
        lines(block.text);
        break;
      case "gap":
        y -= LEADING / 2;
        break;
    }
  }

  return pdf.save();
}

// ---------- Word ----------

export async function tailoredCvDocx(
  text: string,
  style: CvStyle | null = null,
): Promise<Buffer> {
  const look = cvLook(style);
  const half = (pt: number) => Math.round(pt * 2);
  const accent = look.accent ?? undefined;
  const center = look.centered ? AlignmentType.CENTER : AlignmentType.LEFT;
  const blocks = cvBlocks(text);
  const children: Paragraph[] = [];
  for (const block of blocks) {
    switch (block.kind) {
      case "name":
        children.push(
          new Paragraph({
            spacing: { after: 60 },
            alignment: center,
            children: [
              new TextRun({
                text: block.text,
                bold: true,
                size: half(look.name),
                color: accent,
              }),
            ],
          }),
        );
        break;
      case "contact":
        children.push(
          new Paragraph({
            spacing: { after: 0 },
            alignment: center,
            children: [
              new TextRun({
                text: block.text,
                size: half(look.body - 0.5),
                color: "595959",
              }),
            ],
          }),
        );
        break;
      case "heading":
        children.push(
          new Paragraph({
            spacing: { before: 240, after: 100 },
            border: {
              bottom: {
                style: BorderStyle.SINGLE,
                size: 6,
                color: look.accent ?? "808080",
                space: 2,
              },
            },
            children: [
              new TextRun({
                text: block.text,
                bold: true,
                size: half(look.heading),
                color: accent,
              }),
            ],
          }),
        );
        break;
      case "role":
        children.push(
          new Paragraph({
            spacing: { before: 80, after: 40 },
            // A4 width (11906) less the two 1000 margins, in twips.
            tabStops: [{ type: TabStopType.RIGHT, position: 9906 }],
            children: [
              new TextRun({ text: block.text, bold: true }),
              new TextRun({ text: `\t${block.date}`, color: "595959" }),
            ],
          }),
        );
        break;
      case "bullet":
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { after: 40 },
            children: [new TextRun(block.text)],
          }),
        );
        break;
      case "text":
        children.push(
          new Paragraph({
            spacing: { after: 60 },
            alignment: AlignmentType.LEFT,
            children: [new TextRun(block.text)],
          }),
        );
        break;
      case "gap":
        children.push(new Paragraph({ spacing: { after: 0 }, children: [] }));
        break;
    }
  }

  const doc = new Document({
    creator: nameOf(blocks),
    title: `CV: ${nameOf(blocks)}`,
    styles: {
      default: {
        document: { run: { font: look.font, size: half(look.body) } },
      },
    },
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1000, bottom: 1000, left: 1000, right: 1000 },
          },
        },
        children,
      },
    ],
  });
  return Packer.toBuffer(doc);
}
