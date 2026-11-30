import { load } from "cheerio";
import { strFromU8, unzipSync } from "fflate";
import { PDFDict, PDFDocument, PDFName } from "pdf-lib";
import { getDocumentProxy, getResolvedPDFJS } from "unpdf";
import { z } from "zod";

import { isHeading } from "./cv-text";

// The look of the uploaded CV: its font, sizes, accent colour and whether
// the name is centred. Used to lay out tailored downloads so they look
// like the person's own CV, when the original file can't be edited in place.

export const CvStyle = z.object({
  /** The CV's main font as named in the file, e.g. "Calibri". */
  font: z.string().nullable(),
  serif: z.boolean(),
  nameSize: z.number().nullable(),
  headingSize: z.number().nullable(),
  bodySize: z.number().nullable(),
  /** "#rrggbb" used for the name or headings, if not black or grey. */
  accent: z.string().nullable(),
  centered: z.boolean(),
});
export type CvStyle = z.infer<typeof CvStyle>;

export function readCvStyle(value: unknown): CvStyle | null {
  const parsed = CvStyle.safeParse(value);
  return parsed.success ? parsed.data : null;
}

const SERIF =
  /times|georgia|garamond|cambria|palatino|baskerville|book ?antiqua|bookman|caslon|minion|merriweather|lora|playfair|libre ?baskerville|crimson|charter|didot|bodoni|constantia|century|serif/i;
const SKIP_FONT = /symbol|wingding|dingbat|emoji|fontawesome|icon/i;

/** "ABCDEF+Calibri-BoldItalic" → "Calibri"; "TimesNewRomanPSMT" → "Times New Roman". */
export function familyName(raw: string): string {
  let name = raw.replace(/^\//, "").replace(/^[A-Z]{6}\+/, "");
  name = name.split(/[-,]/)[0];
  name = name.replace(/(PSMT|PS|MT|Std|Pro|LT)$/g, "");
  name = name.replace(
    /(Bold|Italic|Oblique|Regular|Medium|Light|Semibold|SemiBold|Black)+$/g,
    "",
  );
  // Split CamelCase: "TimesNewRoman" → "Times New Roman".
  return name.replace(/([a-z])([A-Z])/g, "$1 $2").trim() || raw;
}

/** Most saturated, non-grey colour, as "#rrggbb", or null. */
function accentOf(colours: string[]): string | null {
  for (const hex of colours) {
    const m = hex.match(/^#?([0-9a-f]{6})$/i);
    if (!m) continue;
    const n = Number.parseInt(m[1], 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    if (Math.max(r, g, b) - Math.min(r, g, b) >= 40)
      return `#${m[1].toLowerCase()}`;
  }
  return null;
}

function mostCommon<T>(items: T[]): T | null {
  const counts = new Map<T, number>();
  for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1);
  let best: T | null = null;
  let max = 0;
  for (const [item, count] of counts) {
    if (count > max) {
      best = item;
      max = count;
    }
  }
  return best;
}

const round = (n: number) => Math.round(n * 2) / 2;

// ---------- PDF ----------

async function pdfFonts(bytes: Uint8Array): Promise<string[]> {
  try {
    const doc = await PDFDocument.load(bytes, {
      ignoreEncryption: true,
      updateMetadata: false,
    });
    const names: string[] = [];
    for (const [, obj] of doc.context.enumerateIndirectObjects()) {
      if (!(obj instanceof PDFDict)) continue;
      if (obj.get(PDFName.of("Type"))?.toString() !== "/Font") continue;
      const base = obj.get(PDFName.of("BaseFont"))?.toString();
      if (base && !SKIP_FONT.test(base)) names.push(familyName(base));
    }
    return names;
  } catch {
    return [];
  }
}

export async function styleFromPdf(bytes: Uint8Array): Promise<CvStyle> {
  const fonts = await pdfFonts(bytes);
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const page = await pdf.getPage(1);
  const width = page.getViewport({ scale: 1 }).width;
  const content = await page.getTextContent();
  const items = (
    content.items as { str: string; transform: number[]; width: number }[]
  ).filter((i) => "str" in i && i.str.trim());

  const sizeOf = (i: (typeof items)[number]) => round(Math.abs(i.transform[3]));
  // Body size: the size most of the words are set in.
  const body =
    mostCommon(items.flatMap((i) => Array(i.str.length).fill(sizeOf(i)))) ??
    null;
  const first = items[0];
  const nameSize = first ? sizeOf(first) : null;
  // The name is often in capitals too, so headings start after it.
  const heading = items.slice(1).find((i) => isHeading(i.str));
  const centered = first
    ? Math.abs(first.transform[4] + first.width / 2 - width / 2) < width * 0.06
    : false;

  // Fill colours in the order they're set, the first saturated one wins.
  const { OPS } = await getResolvedPDFJS();
  const ops = await page.getOperatorList();
  const colours: string[] = [];
  ops.fnArray.forEach((fn, k) => {
    if (fn === OPS.setFillRGBColor) colours.push(String(ops.argsArray[k][0]));
  });

  const font = mostCommon(fonts);
  return {
    font,
    serif: font ? SERIF.test(font) : false,
    nameSize: nameSize && body && nameSize > body ? nameSize : null,
    headingSize: heading ? sizeOf(heading) : null,
    bodySize: body,
    accent: accentOf(colours),
    centered,
  };
}

// ---------- Word ----------

export function styleFromDocx(bytes: Uint8Array): CvStyle {
  const files = unzipSync(bytes);
  const xml = (path: string) =>
    files[path] ? load(strFromU8(files[path]), { xml: true }) : null;
  const doc = xml("word/document.xml");
  const styles = xml("word/styles.xml");
  const theme = xml("word/theme/theme1.xml");

  const themeFont = (which: string | undefined) => {
    if (!which || !theme) return null;
    const kind = which.startsWith("major") ? "a\\:majorFont" : "a\\:minorFont";
    return theme(`${kind} > a\\:latin`).attr("typeface") ?? null;
  };
  const fontFrom = (rFonts: ReturnType<NonNullable<typeof styles>>) =>
    rFonts.attr("w:ascii") ?? themeFont(rFonts.attr("w:asciiTheme")) ?? null;

  // Paragraph style id → its run properties, for name and heading lookups.
  const styleRun = (id: string | undefined) =>
    id && styles
      ? styles(`w\\:style[w\\:styleId="${id}"] w\\:rPr`).first()
      : null;

  let font: string | null = null;
  let bodySize: number | null = null;
  if (styles) {
    const normal = styles('w\\:style[w\\:styleId="Normal"] w\\:rPr').first();
    const defaults = styles("w\\:docDefaults w\\:rPrDefault w\\:rPr").first();
    font =
      fontFrom(normal.find("w\\:rFonts").first()) ??
      fontFrom(defaults.find("w\\:rFonts").first());
    const sz =
      normal.find("w\\:sz").attr("w:val") ??
      defaults.find("w\\:sz").attr("w:val");
    bodySize = sz ? Number(sz) / 2 : null;
  }

  let nameSize: number | null = null;
  let headingSize: number | null = null;
  let centered = false;
  const colours: string[] = [];
  if (doc) {
    const paras = doc("w\\:body w\\:p").toArray();
    const textOf = (p: (typeof paras)[number]) =>
      doc(p).find("w\\:t").text().trim();
    const runProps = (p: (typeof paras)[number]) => {
      const run = doc(p).find("w\\:r > w\\:rPr").first();
      const style = styleRun(doc(p).find("w\\:pStyle").attr("w:val"));
      const pick = (tag: string) =>
        run.find(tag).attr("w:val") ?? style?.find(tag).attr("w:val");
      return { size: pick("w\\:sz"), colour: pick("w\\:color") };
    };
    const name = paras.find((p) => textOf(p));
    if (name) {
      const { size, colour } = runProps(name);
      if (size) nameSize = Number(size) / 2;
      if (colour) colours.push(`#${colour}`);
      centered = doc(name).find("w\\:pPr > w\\:jc").attr("w:val") === "center";
    }
    const heading = paras
      .slice(name ? paras.indexOf(name) + 1 : 0)
      .find((p) => isHeading(textOf(p)));
    if (heading) {
      const { size, colour } = runProps(heading);
      if (size) headingSize = Number(size) / 2;
      if (colour) colours.push(`#${colour}`);
    }
    // A run-level font beats the default when most of the text uses it.
    const runFonts = doc("w\\:r > w\\:rPr > w\\:rFonts")
      .toArray()
      .map((el) => doc(el).attr("w:ascii"))
      .filter((f): f is string => Boolean(f));
    font = mostCommon(runFonts) ?? font;
  }

  return {
    font,
    serif: font ? SERIF.test(font) : false,
    nameSize,
    headingSize,
    bodySize,
    accent: accentOf(colours),
    centered,
  };
}
