import { composeScreen, type ComposeInput } from "@t3tools/shared/design/compose";
import { expect, it } from "vite-plus/test";

import { sheetResolved } from "./pageBytes.logic";

/** A worker's page composed with what its host read for it, and every address it asked for. */
const composed = (
  body: string,
  theme: string,
  read: { readonly pictures?: Record<string, string>; readonly sheets?: Record<string, string> },
) => {
  const asked: string[] = [];
  const bytes: NonNullable<ComposeInput["bytes"]> = {
    picture: (address) => {
      asked.push(address);
      return read.pictures?.[address] ?? null;
    },
    sheet: (address) => {
      asked.push(address);
      return read.sheets?.[address] ?? null;
    },
  };
  const page = composeScreen({
    text: `<!doctype html>\n<title>Home</title>\n<body>\n${body}\n</body>\n`,
    design: { theme, parts: new Map(), code: new Map() },
    assetUrl: () => null,
    tailwind: { url: "/tailwind.js" },
    marked: false,
    bytes,
  });
  return { page, asked: [...new Set(asked)].toSorted() };
};

// witness: packages/shared/src/design/compose.ts | return tag === "img" || (tag === "source" && (parent === "picture" || parent === "video")); → return true;
it("STG-BYTESPICTURES: The app reads for a worker's page only what its frame loads as a picture, by element: an image's src, a source's src in a picture or a video, a video's poster, an SVG image's href, a url() in a style; never a link, a stylesheet link, a script, a frame or an audio source, and only those it read are written in; breaks: the app sends a GET to every page a design links to, an unsubscribe or a pay link among them", () => {
  const body = [
    '<a href="https://shop.example/unsubscribe?id=7">Leave</a>',
    '<script src="https://ph.example/s.js"></script>',
    '<iframe src="https://ph.example/f.html"></iframe>',
    '<img alt="a > b" src="https://ph.example/a.jpg?w=1&amp;h=2">',
    '<picture><source src="https://ph.example/b.jpg"></picture>',
    '<audio><source src="https://ph.example/c.mp3"></audio>',
    '<video poster="https://ph.example/d.jpg"><source src="https://ph.example/e.mp4"></video>',
    '<svg><image href="https://ph.example/f.png"/><image xlink:href="https://ph.example/g.png"/></svg>',
    '<div style="background:url(&quot;https://ph.example/h.png&quot;)"></div>',
    "<style>.x{background:url(https://ph.example/i.png)}</style>",
  ].join("\n");
  const { page, asked } = composed(body, "", {
    pictures: {
      "https://ph.example/a.jpg?w=1&h=2": "data:image/jpeg;base64,QQ==",
      "https://ph.example/h.png": "data:image/png;base64,SA==",
    },
  });
  expect(asked).toEqual([
    "https://ph.example/a.jpg?w=1&h=2",
    "https://ph.example/b.jpg",
    "https://ph.example/d.jpg",
    "https://ph.example/e.mp4",
    "https://ph.example/f.png",
    "https://ph.example/g.png",
    "https://ph.example/h.png",
    "https://ph.example/i.png",
  ]);
  expect(page.live.body).toContain('src="data:image/jpeg;base64,QQ=="');
  expect(page.live.body).toContain("data:image/png;base64,SA==");
  expect(page.live.body).toContain('href="https://shop.example/unsubscribe?id=7"');
  expect(page.live.body).toContain('poster="https://ph.example/d.jpg"');
});

// witness: apps/web/src/components/zerops/designs/stage/pageBytes.logic.ts | return `url(${quote}${new URL(trimmed, base).href}${quote})`; → return `url(${quote}${trimmed}${quote})`;
it("STG-BYTESRELATIVE: Another site's style sheet written into a page names its files by full addresses, resolved against where it was answered from, a protocol-relative one too, and one that imports another sheet is left to the frame; breaks: a sheet naming its fonts relative to itself loses them once its text stands in the page", () => {
  const css = [
    '@font-face{font-family:Inter;src:url("font-files/Inter.woff2") format("woff2")}',
    "@font-face{font-family:Inter;src:url(//cdn.example/Inter-Bold.woff2)}",
    ".dot{background:url(data:image/png;base64,AA==)}",
  ].join("\n");
  const resolved = sheetResolved(css, "https://rsms.me/inter/inter.css");
  expect(resolved).toContain('url("https://rsms.me/inter/font-files/Inter.woff2")');
  expect(resolved).toContain("url(https://cdn.example/Inter-Bold.woff2)");
  expect(resolved).toContain("url(data:image/png;base64,AA==)");
  expect(
    sheetResolved('@import "more.css";\n' + css, "https://rsms.me/inter/inter.css"),
  ).toBeNull();
});

// witness: packages/shared/src/design/compose.ts | : [`<style>${plainStyles.replace(/<\/style/gi, "<\\/style")}</style>`]), → : [`<style>${plainStyles}</style>`]),
it("STG-BYTESSTYLEEND: Another site's style sheet written into a page's style element never ends it: what would close the element stays inside it; breaks: a sheet holding '</style>' ends the style there and the rest of its text becomes the page's own markup, a script among it", () => {
  const sheet =
    "@font-face{font-family:A;src:url(data:font/woff2;base64,AA==)}\n/* </style><script>alert(1)</script> */";
  const { page } = composed("<p>Hi</p>", "@import url(https://fonts.example/a.css);", {
    sheets: { "https://fonts.example/a.css": sheet },
  });
  const plain = page.document.slice(page.document.indexOf("<style>"));
  // The plain style's one end is its own: the sheet's text, its words included, before it.
  expect(plain.slice(0, plain.indexOf("</style>"))).toContain("<script>alert(1)</script>");
  expect(page.live.imports).toContain("@font-face{font-family:A");
});

// witness: packages/shared/src/design/compose.ts | if (condition === "") return css; → if (condition !== "") return css;
it("STG-BYTESCONDITION: An imported sheet keeps the condition it was imported under: one with a media query is written inside that query, one under a layer or a supports condition is left to the frame; breaks: a print or wide-screen only sheet applies to every page once its text stands bare", () => {
  const theme = [
    "@import url(https://fonts.example/a.css) screen and (min-width: 600px);",
    "@import url(https://fonts.example/b.css) layer(base);",
    "@import url(https://fonts.example/c.css) supports(display: grid);",
  ].join("\n");
  const { page, asked } = composed("<p>Hi</p>", theme, {
    sheets: { "https://fonts.example/a.css": ".a{color:red}" },
  });
  expect(asked).toEqual(["https://fonts.example/a.css"]);
  expect(page.live.imports).toContain("@media screen and (min-width: 600px) {\n.a{color:red}\n}");
  expect(page.live.imports).toContain("@import url(https://fonts.example/b.css) layer(base);");
  expect(page.live.imports).toContain(
    "@import url(https://fonts.example/c.css) supports(display: grid);",
  );
});
