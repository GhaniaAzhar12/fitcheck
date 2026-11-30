import "server-only";

import { DocxError, docxParagraphs } from "./cv-docx";
import { CvError, MAX_CV_BYTES, readCvPdf } from "./cv-pdf";
import { type CvStyle, styleFromDocx, styleFromPdf } from "./cv-style";

/** Longer than this and a Word CV is cut, which would break in-place edits. */
const MAX_DOCX_CHARS = 30_000;
const MIN_CHARS = 200;

export type CvUpload = {
  text: string;
  pages: number | null;
  fileName: string;
  bytes: Uint8Array<ArrayBuffer>;
  type: "pdf" | "docx";
  style: CvStyle | null;
};

const startsWith = (bytes: Uint8Array, sig: string) =>
  new TextDecoder().decode(bytes.subarray(0, sig.length)) === sig;

/**
 * Reads an uploaded CV, PDF or Word. Keeps the file and its look so
 * tailored downloads can match it. Throws CvError with a message that is
 * safe to show.
 */
export async function readCvFile(file: File): Promise<CvUpload> {
  if (file.size === 0) throw new CvError("Choose a PDF or Word file first.");
  if (file.size > MAX_CV_BYTES) {
    throw new CvError(
      "That file is over 4 MB. Save a smaller copy and try again.",
    );
  }
  const bytes = new Uint8Array(await file.arrayBuffer());

  if (startsWith(bytes, "%PDF-")) {
    const cv = await readCvPdf(file);
    // The look is a nice-to-have: a PDF we can read but not style still uploads.
    const style = await styleFromPdf(bytes).catch(() => null);
    return { ...cv, bytes, type: "pdf", style };
  }

  if (startsWith(bytes, "PK")) {
    let paragraphs: string[];
    try {
      paragraphs = docxParagraphs(bytes);
    } catch (error) {
      if (error instanceof DocxError) throw new CvError(error.message);
      throw new CvError(
        "We couldn't read that Word file. Save it again as .docx.",
      );
    }
    const text = paragraphs.join("\n");
    if (text.replace(/\s/g, "").length < MIN_CHARS) {
      throw new CvError(
        "We couldn't find much text in that Word file. If your CV is in text boxes or an image, export it as PDF instead.",
      );
    }
    if (text.length > MAX_DOCX_CHARS) {
      throw new CvError(
        "That CV is very long. Keep it under about 10 pages and try again.",
      );
    }
    let style: CvStyle | null = null;
    try {
      style = styleFromDocx(bytes);
    } catch {
      style = null;
    }
    const name = file.name.split(/[\\/]/).pop() ?? "cv.docx";
    return {
      text,
      pages: null,
      fileName: name.replace(/[^\w.\- ()]/g, "_").slice(0, 120) || "cv.docx",
      bytes,
      type: "docx",
      style,
    };
  }

  throw new CvError(
    "Upload your CV as a PDF or a Word (.docx) file. Older .doc files: save as .docx first.",
  );
}
