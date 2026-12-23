/**
 * A PDF of screens, one page each: the screen's picture (a JPEG, as the browser drew it) filling
 * the page, and its words over it in invisible text where they stand, so the PDF reads, finds and
 * copies as the screen's words while it looks exactly like the screen. A page's size is the
 * screen's in CSS pixels, written as points (1 px = 0.75 pt), so it prints at the size it is seen;
 * a screen longer than a PDF page may be (200 inches) is drawn smaller to fit, whole on its page.
 */

/** One line of words on a page, in the screen's pixels from its top left. */
export interface PdfWords {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Its font size in pixels. */
  readonly size: number;
}

export interface PdfPage {
  /** The page's size in CSS pixels. */
  readonly width: number;
  readonly height: number;
  /** The picture: a baseline JPEG's bytes and its size in pixels. */
  readonly jpeg: Uint8Array;
  readonly pixelWidth: number;
  readonly pixelHeight: number;
  readonly words: ReadonlyArray<PdfWords>;
}

const PT_PER_PX = 0.75;
/** The longest side a PDF page may have (200 inches): a longer screen's page is drawn smaller. */
const PAGE_MAX_PT = 14_400;
/** Helvetica's average advance per font size, to stretch invisible words over their line. */
const HELVETICA_ADVANCE = 0.5;

const encoder = new TextEncoder();

const number = (value: number) => {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? "0" : String(rounded);
};

/**
 * A text string as PDF writes it in WinAnsi: brackets and backslashes escaped, anything Latin-1
 * cannot hold as a question mark.
 */
export const pdfString = (text: string): string => {
  let out = "(";
  for (const character of text) {
    const code = character.codePointAt(0)!;
    if (character === "(" || character === ")" || character === "\\") out += `\\${character}`;
    else if (code < 32 || code > 255) out += "?";
    else if (code > 126) out += `\\${code.toString(8).padStart(3, "0")}`;
    else out += character;
  }
  return `${out})`;
};

/** The whole file's bytes. */
export function writePdf(pages: ReadonlyArray<PdfPage>): Uint8Array<ArrayBuffer> {
  const chunks: Uint8Array[] = [];
  let length = 0;
  const offsets: number[] = [];
  const push = (part: string | Uint8Array) => {
    const bytes = typeof part === "string" ? encoder.encode(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };
  /** Object numbers: 1 catalog, 2 pages, 3 font, then per page: page, content, picture. */
  const object = (id: number, body: string | ReadonlyArray<string | Uint8Array>) => {
    offsets[id] = length;
    push(`${id} 0 obj\n`);
    for (const part of typeof body === "string" ? [body] : body) push(part);
    push("\nendobj\n");
  };

  push("%PDF-1.4\n");
  const pageIds = pages.map((_, index) => 4 + index * 3);
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(
    2,
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`,
  );
  object(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");

  pages.forEach((page, index) => {
    const id = pageIds[index]!;
    const pt = Math.min(PT_PER_PX, PAGE_MAX_PT / page.width, PAGE_MAX_PT / page.height);
    const width = page.width * pt;
    const height = page.height * pt;
    const content = [
      `q ${number(width)} 0 0 ${number(height)} 0 0 cm /P Do Q`,
      // Invisible text (render mode 3): there to be read, found and copied, never seen.
      ...page.words.flatMap((words) => {
        if (words.text.trim() === "") return [];
        const size = words.size * pt;
        const natural = words.text.length * size * HELVETICA_ADVANCE;
        const stretch = natural > 0 ? (words.width * pt * 100) / natural : 100;
        // The baseline sits about four fifths down the line box.
        const baseline = height - (words.y + words.height * 0.8) * pt;
        return [
          `BT 3 Tr /F 1 Tf ${number(size)} 0 0 ${number(size)} ${number(words.x * pt)} ${number(baseline)} Tm ${number(stretch)} Tz ${pdfString(words.text)} Tj ET`,
        ];
      }),
    ].join("\n");
    object(
      id,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${number(width)} ${number(height)}] /Resources << /Font << /F 3 0 R >> /XObject << /P ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`,
    );
    const contentBytes = encoder.encode(content);
    object(id + 1, [`<< /Length ${contentBytes.length} >>\nstream\n`, contentBytes, "\nendstream"]);
    object(id + 2, [
      `<< /Type /XObject /Subtype /Image /Width ${page.pixelWidth} /Height ${page.pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`,
      page.jpeg,
      "\nendstream",
    ]);
  });

  const count = 4 + pages.length * 3;
  const xref = length;
  push(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let id = 1; id < count; id++) push(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}
