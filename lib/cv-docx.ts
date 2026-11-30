import { type CheerioAPI, load } from "cheerio";
import type { Element } from "domhandler";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

// A Word CV is kept as the person uploaded it. Its text is one line per
// paragraph; an edited copy of that text is written back into the same
// file, changing only the words, so fonts, colours, bullets, columns and
// spacing stay exactly as they were.

const DOCUMENT = "word/document.xml";

/** Things that make a file not a readable Word CV, safe to show as-is. */
export class DocxError extends Error {}

function readDocument(bytes: Uint8Array) {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new DocxError(
      "We couldn't open that Word file. Save it again as .docx and retry.",
    );
  }
  const xml = files[DOCUMENT];
  if (!xml) {
    throw new DocxError("That isn't a Word document. Save it as .docx.");
  }
  const $ = load(strFromU8(xml), { xml: true });
  // Text boxes are stored twice (modern and fallback copies): keep one.
  $("mc\\:Fallback").remove();
  return { files, $ };
}

type Segment =
  | { kind: "text"; node: Element; text: string }
  | { kind: "tab"; node: Element; text: "\t" }
  | { kind: "other"; node: Element; text: string };

/** Paragraphs in reading order, tables and text boxes included. */
function paragraphs($: CheerioAPI): Element[] {
  return $("w\\:body w\\:p").toArray();
}

/** The paragraph's own runs, not those of a text box nested inside it. */
function segments($: CheerioAPI, p: Element): Segment[] {
  const out: Segment[] = [];
  $(p)
    .find("w\\:t, w\\:tab, w\\:br, w\\:cr, w\\:noBreakHyphen")
    .each((_, node) => {
      if ($(node).closest("w\\:p")[0] !== p) return;
      // A tab stop definition in the paragraph's properties isn't text.
      if ($(node).closest("w\\:pPr, w\\:rPr").length) return;
      const name = node.tagName;
      if (name === "w:t")
        out.push({ kind: "text", node, text: $(node).text() });
      else if (name === "w:tab") out.push({ kind: "tab", node, text: "\t" });
      else if (name === "w:noBreakHyphen")
        out.push({ kind: "other", node, text: "-" });
      // A line break inside a paragraph reads as a space on one line.
      else out.push({ kind: "other", node, text: " " });
    });
  return out;
}

const textOf = (segs: Segment[]) => segs.map((s) => s.text).join("");

/** One string per paragraph, in order. Empty paragraphs are kept. */
export function docxParagraphs(bytes: Uint8Array): string[] {
  const { $ } = readDocument(bytes);
  return paragraphs($).map((p) => textOf(segments($, p)).replace(/\s+$/, ""));
}

// ---------- writing an edit back ----------

type Op =
  | { kind: "same"; from: number; to: string }
  | { kind: "change"; from: number[]; to: string[] };

/** Lines in common (LCS), then runs of removed and added lines between. */
export function diffLines(before: string[], after: string[]): Op[] {
  const n = before.length;
  const m = after.length;
  const lcs = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i][j] =
        before[i] === after[j]
          ? lcs[i + 1][j + 1] + 1
          : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const ops: Op[] = [];
  let removed: number[] = [];
  let added: string[] = [];
  const flush = () => {
    if (removed.length || added.length)
      ops.push({ kind: "change", from: removed, to: added });
    removed = [];
    added = [];
  };
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && before[i] === after[j]) {
      flush();
      ops.push({ kind: "same", from: i, to: after[j] });
      i++;
      j++;
    } else if (j < m && (i === n || lcs[i][j + 1] >= lcs[i + 1][j])) {
      added.push(after[j++]);
    } else {
      removed.push(i++);
    }
  }
  flush();
  return ops;
}

function setText($: CheerioAPI, node: Element, text: string) {
  // A tab inside new text becomes a real tab, so tab stops still line up.
  const parts = text.split("\t");
  const replacement: string[] = [];
  parts.forEach((part, k) => {
    if (k > 0) replacement.push("<w:tab/>");
    if (part)
      replacement.push(`<w:t xml:space="preserve">${escapeXml(part)}</w:t>`);
  });
  if (!replacement.length) replacement.push('<w:t xml:space="preserve"></w:t>');
  $(node).replaceWith(replacement.join(""));
}

function escapeXml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Changes a paragraph's text to `next`, touching as little as possible:
 * only the runs covering the part that differs. So "Frontend:" stays bold
 * when the list after it changes, and a date after a tab keeps its place.
 */
function setParagraphText($: CheerioAPI, p: Element, next: string) {
  const segs = segments($, p);
  const before = textOf(segs);
  if (before === next) return;

  // The changed part: before[start, endB) becomes next[start, endN).
  let start = 0;
  while (
    start < before.length &&
    start < next.length &&
    before[start] === next[start]
  )
    start++;
  let endB = before.length;
  let endN = next.length;
  while (endB > start && endN > start && before[endB - 1] === next[endN - 1]) {
    endB--;
    endN--;
  }
  const insert = next.slice(start, endN);

  let pos = 0;
  const placed = segs.map((seg) => {
    const at = { seg, from: pos, to: pos + seg.text.length };
    pos = at.to;
    return at;
  });
  const texts = placed.filter((x) => x.seg.kind === "text");

  if (!texts.length) {
    // No text run at all (an empty paragraph): add one in the paragraph's
    // own run style, after any tabs or breaks it has.
    const rPr = $(p).find("w\\:pPr > w\\:rPr").first();
    const props = rPr.length ? $.xml(rPr) : "";
    $(p).append(
      `<w:r>${props}<w:t xml:space="preserve">${escapeXml(insert)}</w:t></w:r>`,
    );
    return;
  }

  // The run that takes the new words: the one the change starts in, else
  // the run just before it (appending at the end), else the first run.
  const target =
    texts.find((x) => x.from <= start && start < x.to) ??
    [...texts].reverse().find((x) => x.to <= start) ??
    texts[0];

  const clamp = (n: number, len: number) => Math.max(0, Math.min(n, len));
  for (const x of placed) {
    const len = x.seg.text.length;
    const touched = x.from < endB && x.to > start;
    if (x === target) {
      const head = x.seg.text.slice(0, clamp(start - x.from, len));
      const tail = x.seg.text.slice(clamp(endB - x.from, len));
      setText($, x.seg.node, head + insert + tail);
    } else if (touched && x.seg.kind === "text") {
      const head = x.seg.text.slice(0, clamp(start - x.from, len));
      const tail = x.seg.text.slice(clamp(endB - x.from, len));
      setText($, x.seg.node, head + tail);
    } else if (touched) {
      $(x.seg.node).remove();
    }
  }
}

/**
 * Removes a paragraph, or empties it where Word needs one to stay: the
 * last paragraph in a table cell, or one that ends a section.
 */
function removeParagraph($: CheerioAPI, p: Element) {
  const cell = $(p).parent("w\\:tc");
  const onlyInCell = cell.length > 0 && cell.children("w\\:p").length === 1;
  if (onlyInCell || $(p).find("w\\:pPr > w\\:sectPr").length) {
    setParagraphText($, p, "");
    return;
  }
  $(p).remove();
}

/**
 * Writes `editedText` (one line per paragraph) into the original file.
 * Unchanged lines are left alone; changed lines keep their paragraph's
 * style; new lines copy the style of the paragraph above; removed lines
 * remove their paragraph.
 */
export function applyDocxEdits(
  bytes: Uint8Array,
  editedText: string,
): Uint8Array {
  const { files, $ } = readDocument(bytes);
  const paras = paragraphs($);
  const before = paras.map((p) => textOf(segments($, p)).replace(/\s+$/, ""));
  // The editor trims blank lines at the ends; keep the file's own, since
  // Word needs e.g. the empty paragraph after a final table.
  const edited = editedText.replace(/\r\n?/g, "\n").split("\n");
  const blank = (l: string) => l.trim() === "";
  const lead = before.findIndex((l) => !blank(l));
  const trail = [...before].reverse().findIndex((l) => !blank(l));
  while (edited.length && blank(edited[0])) edited.shift();
  while (edited.length && blank(edited[edited.length - 1])) edited.pop();
  const after =
    lead < 0
      ? edited
      : [
          ...before.slice(0, lead),
          ...edited,
          ...before.slice(before.length - trail),
        ];

  let last: Element | null = null;
  for (const op of diffLines(before, after)) {
    if (op.kind === "same") {
      last = paras[op.from];
      continue;
    }
    const pairs = Math.min(op.from.length, op.to.length);
    for (let k = 0; k < pairs; k++) {
      last = paras[op.from[k]];
      setParagraphText($, last, op.to[k]);
    }
    for (const index of op.from.slice(pairs)) removeParagraph($, paras[index]);
    for (const line of op.to.slice(pairs)) {
      const model = last ?? paras[0];
      if (!model) continue;
      const copy = $(model).clone();
      $(model).after(copy);
      const el = copy[0] as Element;
      // A copied paragraph must not keep the model's bookmarks or IDs.
      copy.find("w\\:bookmarkStart, w\\:bookmarkEnd").remove();
      setParagraphText($, el, line);
      last = el;
    }
  }

  const out: Record<string, Uint8Array> = { ...files };
  out[DOCUMENT] = strToU8($.xml());
  return zipSync(out, { level: 6 });
}
