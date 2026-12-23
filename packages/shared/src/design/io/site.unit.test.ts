import { unzipSync } from "fflate";
import { expect, it } from "vite-plus/test";

import { composeScreen } from "../compose.ts";
import { siteFiles, siteSets, TAILWIND_FILE, zipSite } from "./site.ts";

/** A picture as the export puts it in a page: its bytes as data. */
const PICTURE = "data:image/png;base64,iVBO";
const decode = (bytes: Uint8Array | undefined) => new TextDecoder().decode(bytes);

const SITE = siteFiles({
  name: "Fernwood",
  screens: [
    {
      file: "home.html",
      title: "Home",
      page: `<!doctype html>\n<html data-theme="dark">\n<head>\n<script src="assets/tailwind.js"></script>\n<style type="text/tailwindcss">.hero{background:url("${PICTURE}")}</style>\n</head>\n<body class="p-8"><img src="${PICTURE}"><img src="${PICTURE}"><a data-go="checkout.html">Buy</a></body>\n</html>`,
      preview: { bytes: new Uint8Array([1]), extension: "webp", ground: "rgb(250 247 240)" },
    },
    {
      file: "checkout.html",
      title: "Checkout",
      page: "<!doctype html>\n<html>\n<body>Pay</body>\n</html>",
      preview: null,
    },
  ],
  tailwind: new Uint8Array([47, 47]),
});

// witness: packages/shared/src/design/io/site.ts |       return file; →       return whole;
it("DIO-SITE: A design handed on is a folder that works from disk: each screen a page under its own file name with its pictures as files, named once, Tailwind one file beside them, and its presses carried", () => {
  expect([...SITE.keys()].toSorted()).toEqual([
    "assets/picture-1.png",
    "assets/tailwind.js",
    "checkout.html",
    "home.html",
    "index.html",
    "previews/home.webp",
  ]);
  const home = decode(SITE.get("home.html"));
  expect(home).not.toContain("data:image");
  expect(home).toContain('<img src="assets/picture-1.png"><img src="assets/picture-1.png">');
  expect(home).toContain('.hero{background:url("assets/picture-1.png")}');
  expect(home).toContain('<html data-theme="dark">');
  expect(home).toMatch(
    /<a data-go="checkout.html">Buy<\/a><script>const SIZES = \{"home.html":\[480,null\],"checkout.html":\[480,null\]\};\nconst screenOf/u,
  );
  expect(Object.keys(unzipSync(zipSite(SITE))).toSorted()).toEqual([...SITE.keys()].toSorted());
});

// witness: packages/shared/src/design/io/site.ts | const first = input.screens[0]; → const first = input.screens[1];
it("DIO-SITEINDEX: A design handed on opens on its pages together, each a link to its page with its picture, and Play starts at the first; breaks: somebody sent the link starts in the middle of the design", () => {
  const index = decode(SITE.get("index.html"));
  expect(index).toContain("<title>Fernwood</title>");
  expect([...index.matchAll(/<a href="([^"]+)" style/gu)].map((match) => match[1])).toEqual([
    "home.html",
    "checkout.html",
  ]);
  expect(index).toContain('<img src="previews/home.webp" alt=""');
  expect(index).toContain('<a class="play" href="home.html">Play</a>');
});

// witness: packages/shared/src/design/io/site.ts | const desktop = (file: string) => desktopOf(file, present) ?? file; → const desktop = (file: string) => file;
it("DIO-SITESETS: A design handed on stands a phone's page with its desktop page and a page's versions with it, each set where its first page comes; breaks: a visitor finds a phone's page apart from the page it is the phone's of", () => {
  expect(
    siteSets([
      "bag.html",
      "home-phone.html",
      "home.html",
      "home.v2-phone.html",
      "home.v2.html",
      "thanks.html",
      "pay-phone.html",
    ]),
  ).toEqual([
    ["bag.html"],
    ["home.html", "home-phone.html", "home.v2.html", "home.v2-phone.html"],
    ["thanks.html"],
    ["pay-phone.html"],
  ]);
});

// witness: packages/shared/src/design/io/site.ts | ${link(screens[index + 1], "The next page", "›")} → ${link(screens[index - 1], "The next page", "›")}
it("DIO-SITEWAY: Every page of a design handed on leads to the page before it, the one after it and back to all of them; breaks: a visitor on a page has no way on but the browser's back", () => {
  const home = decode(SITE.get("home.html"));
  expect(home).toContain('<a href="index.html">All pages</a>');
  expect(home).toContain('<a href="checkout.html" aria-label="The next page: Checkout">');
  expect(decode(SITE.get("checkout.html"))).toContain(
    '<a href="home.html" aria-label="The page before: Home">',
  );
});

// witness: packages/shared/src/design/io/site.ts | const page = local(screen.page).replace( → const page = local(screen.page.replace(/<script>[\s\S]*?<\/script>/gu, "")).replace(
it("DIO-SITERUNS: A screen in the folder runs what Play runs: the page Play loads goes out with the design's own script in it, before the folder's presses; breaks: a press that leads on once its form is complete works in Play and is dead in the folder and at a link", () => {
  const own = `document.querySelector("[data-review-button]").setAttribute("data-go", "thank-you");`;
  const { document } = composeScreen({
    text: `<!doctype html><title>Reserve</title><body><form><button data-review-button>Reserve</button></form>\n<script>${own}</script></body>`,
    design: { theme: null, parts: new Map(), code: new Map() },
    assetUrl: () => null,
    tailwindUrl: TAILWIND_FILE,
    marked: false,
    moving: true,
  });
  const home = decode(
    siteFiles({
      name: "Fernwood",
      screens: [{ file: "home.html", title: "Reserve", page: document, preview: null }],
      tailwind: new Uint8Array(),
    }).get("home.html"),
  );
  expect(document).toContain(own);
  expect(home.split(own)).toHaveLength(2);
  expect(home.indexOf(own)).toBeLessThan(home.indexOf("const SIZES = "));
});

/**
 * Whether a page's way back stays where it stands in a frame of `name`, `top` always another
 * window, as at a link: its own script run against a window and a document standing in for them.
 */
const wayStays = (name: string) => {
  const script =
    /<script>(\(\(\) => \{\s*const way = document\.getElementById\("design-way"\)[\s\S]*?)<\/script>/u.exec(
      decode(SITE.get("home.html")),
    )![1]!;
  let removed = false;
  const element = { remove: () => (removed = true), style: { setProperty: () => {} } };
  const document = {
    getElementById: (id: string) =>
      id === "design-way" || id === "design-way-room" ? element : null,
    elementsFromPoint: () => [],
  };
  // eslint-disable-next-line no-new-func
  new Function(
    "window",
    "document",
    "top",
    "self",
    "addEventListener",
    "setTimeout",
    "innerWidth",
    "innerHeight",
    script,
  )(
    { name },
    document,
    { link: true },
    { name },
    () => {},
    () => {},
    1440,
    900,
  );
  return !removed;
};

// witness: packages/shared/src/design/io/site.ts |   if (window.name === "design-over" || window.name === "design-canvas") { way.remove(); document.getElementById("design-way-room")?.remove(); return; } →   if (top !== self) { way.remove(); document.getElementById("design-way-room")?.remove(); return; }
it("DIO-SITEWAYFRAMED: A page keeps its way back in a frame that says nothing of itself, as every page at a link stands, and leaves it only in a frame named as one that holds it (a page opened over another, the canvas); breaks: at a link the way back is gone from every page", () => {
  expect(wayStays("")).toBe(true);
  expect(wayStays("design-over")).toBe(false);
  expect(wayStays("design-canvas")).toBe(false);
});
