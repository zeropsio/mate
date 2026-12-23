import { expect, it } from "vite-plus/test";

import { writePdf, type PdfPage } from "./pdf.ts";

const decode = (bytes: Uint8Array) => new TextDecoder("latin1").decode(bytes);

const page = (width: number, height: number, words: PdfPage["words"] = []): PdfPage => ({
  width,
  height,
  jpeg: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
  pixelWidth: width * 2,
  pixelHeight: height * 2,
  words,
});

// witness: packages/shared/src/design/io/pdf.ts | for (let id = 1; id < count; id++) push(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`); → for (let id = 1; id < count; id++) push(`${String(offsets[id]! + 1).padStart(10, "0")} 00000 n \n`);
it("DIO-PDFPAGES: A PDF of screens has one page per screen in their order, each the screen's size in points with its picture filling it, and its table names where every object starts, so a reader opens it", () => {
  const bytes = writePdf([page(1440, 900), page(390, 844)]);
  const text = decode(bytes);
  expect(text.startsWith("%PDF-1.4\n")).toBe(true);
  expect(text).toContain("/Kids [4 0 R 7 0 R] /Count 2");
  expect([...text.matchAll(/\/MediaBox \[([^\]]+)\]/gu)].map((m) => m[1])).toEqual([
    "0 0 1080 675",
    "0 0 292.5 633",
  ]);
  expect(text).toContain(
    "/Width 2880 /Height 1800 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length 4",
  );
  const xref = Number(/startxref\n(\d+)\n%%EOF\n$/u.exec(text)![1]);
  expect(text.slice(xref, xref + 4)).toBe("xref");
  const entries = text
    .slice(xref)
    .split("\n")
    .slice(3, 3 + 9);
  for (const [index, entry] of entries.entries()) {
    const offset = Number(entry.slice(0, 10));
    expect(text.slice(offset, offset + `${index + 1} 0 obj`.length)).toBe(`${index + 1} 0 obj`);
  }
});

// witness: packages/shared/src/design/io/pdf.ts | `BT 3 Tr /F 1 Tf → `BT 0 Tr /F 1 Tf
it("DIO-PDFWORDS: A screen's words stand on its PDF page as invisible text at their line, from the top of the page down, stretched over the width they take and escaped, so they are found and copied but the picture is what is seen", () => {
  const text = decode(
    writePdf([
      page(400, 200, [
        { text: "Save (now) \\ 5€", x: 40, y: 20, width: 100, height: 20, size: 16 },
      ]),
    ]),
  );
  const line = /BT .* ET/u.exec(text)![0];
  expect(line).toBe("BT 3 Tr /F 1 Tf 12 0 0 12 30 123 Tm 83.33 Tz (Save \\(now\\) \\\\ 5?) Tj ET");
});

// witness: packages/shared/src/design/io/pdf.ts | const pt = Math.min(PT_PER_PX, PAGE_MAX_PT / page.width, PAGE_MAX_PT / page.height); → const pt = PT_PER_PX;
it("DIO-PDFTALL: A screen longer than a PDF page may be (200 inches) stands whole on its page, drawn smaller, its words smaller with it", () => {
  const text = decode(
    writePdf([page(1440, 28800, [{ text: "Hi", x: 0, y: 0, width: 20, height: 20, size: 16 }])]),
  );
  expect(/\/MediaBox \[([^\]]+)\]/u.exec(text)![1]).toBe("0 0 720 14400");
  expect(text).toContain("/F 1 Tf 8 0 0 8 ");
});
