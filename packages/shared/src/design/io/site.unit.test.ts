import { unzipSync } from "fflate";
import { expect, it } from "vite-plus/test";

import { composeScreen } from "../compose.ts";
import {
  builtRulesOf,
  handedFiles,
  HANDED_VIEW,
  importedRulesOf,
  playingAddress,
  type HandedViews,
} from "./handedOn.ts";
import { pressScripts, siteFiles, siteScreens, TAILWIND_FILE, zipSite } from "./site.ts";
import { waysNamed } from "./ways.ts";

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
      place: { x: 0, y: 0, width: 1440, height: 1800 },
      rules: null,
      picture: null,
    },
    {
      file: "checkout.html",
      title: "Checkout",
      page: "<!doctype html>\n<html>\n<body>Pay</body>\n</html>",
      place: { x: 1560, y: 0, width: 1440, height: 900 },
      rules: null,
      picture: null,
    },
  ],
  tailwind: new Uint8Array([47, 47]),
  viewer: { script: new Uint8Array([1]), style: new Uint8Array([2]) },
  design: {
    files: new Map([
      ["home.html", '<body><x-hero></x-hero><img src="assets/fern.png"></body>'],
      ["checkout.html", "<body>Pay</body>"],
      ["draft.html", "<body>Not handed on</body>"],
      ["parts/hero.html", "<h1><x-mark></x-mark>Plants</h1>"],
      ["parts/mark.html", "<i>F</i>"],
      ["parts/unused.html", "<b>Nobody uses it</b>"],
      ["theme.css", "@theme { --color-brand: #2f6f4f; }"],
      [
        "design.json",
        JSON.stringify({
          name: "Fernwood",
          places: { "home.html": { x: 40, y: 40 } },
          notes: [
            {
              id: "n1",
              by: "Ana",
              who: { kind: "person", id: "user-ana" },
              text: "Too green?",
              x: 1,
              y: 2,
              replies: [{ by: "Ben", at: "2026-12-01T10:00:00Z", text: "Keep it" }],
            },
          ],
          talk: { conversation: "thread-4411" },
        }),
      ],
    ]),
    assets: new Map([["assets/fern.png", PICTURE]]),
    library: null,
  },
});

// witness: packages/shared/src/design/io/site.ts |       return file; →       return whole;
it("DIO-SITE: A design handed on is a folder that works from disk: each screen a page under its own file name with its pictures as files, named once, Tailwind one file beside them, and its presses carried", () => {
  expect([...SITE.keys()].toSorted()).toEqual([
    "assets/picture-1.png",
    "assets/tailwind.js",
    "checkout.html",
    "design.js",
    "home.html",
    "index.html",
    "viewer/viewer.css",
    "viewer/viewer.js",
  ]);
  const home = decode(SITE.get("home.html"));
  expect(home).not.toContain("data:image");
  expect(home).toContain('<img src="assets/picture-1.png"><img src="assets/picture-1.png">');
  expect(home).toContain('.hero{background:url("assets/picture-1.png")}');
  expect(home).toContain('<html data-theme="dark">');
  expect(home).toMatch(
    /<a data-go="checkout.html">Buy<\/a><script>const SIZES = \{"home.html":\[480,null\],"checkout.html":\[480,null\]\};\nconst FILES = \{\};\nconst ON_DEVICE = \{"always":false,"pages":\{\}\};\nconst MARK = "\w+";\nconst designConditions = /u,
  );
  expect(Object.keys(unzipSync(zipSite(SITE))).toSorted()).toEqual([...SITE.keys()].toSorted());
});

/** The view's rules as the index and the viewer both run them. */
const {
  opening: openingView,
  heard: heardView,
  said: saidView,
} = new Function("window", `${HANDED_VIEW}\nreturn window.designView;`)({}) as HandedViews;

/** The design as the folder's data file hands it to the viewer. */
const handed = () => {
  const script = decode(SITE.get("design.js"));
  return JSON.parse(script.slice(script.indexOf("{"), script.lastIndexOf("}") + 1)) as {
    readonly files: Record<string, string>;
    readonly assets: Record<string, string>;
    readonly heights: Record<string, number>;
    readonly pages: Record<string, string>;
  };
};

// witness: packages/shared/src/design/io/site.ts |           pages: Object.fromEntries(shown.map((file) => [file, fileOf(file)])), →           pages: {},
it("DIO-SITEINDEX: A design handed on opens on its canvas: its index loads the design's data file and then the viewer, and the data names every screen's page, its height and its pictures as the folder's own files; breaks: a press on a screen of the canvas opens nothing", () => {
  const index = decode(SITE.get("index.html"));
  expect(index).toContain("<title>Fernwood</title>");
  expect(index).toContain('["design.js","viewer/viewer.js"]');
  expect(handed().pages).toEqual({ "home.html": "home.html", "checkout.html": "checkout.html" });
  expect(handed().heights).toEqual({ "home.html": 1800, "checkout.html": 900 });
  // The picture the page loads as a file is the same file here: once in the folder.
  expect(handed().assets).toEqual({ "assets/fern.png": "assets/picture-1.png" });
});

// witness: packages/shared/src/design/io/site.ts |             [MANIFEST_FILE]: manifest, →             [MANIFEST_FILE]: input.design.files.get(MANIFEST_FILE) ?? manifest,
it("DIO-HANDEDANEW: A design handed on carries its design.json written anew, with its name and where each screen stands and nothing else; breaks: a visitor's copy holds the team's notes, their names and the conversation they came from", () => {
  expect(JSON.parse(handed().files["design.json"]!)).toEqual({
    name: "Fernwood",
    places: { "home.html": { x: 0, y: 0 }, "checkout.html": { x: 1560, y: 0 } },
  });
  const whole = decode(SITE.get("design.js"));
  for (const kept of ["Too green?", "Ana", "user-ana", "Keep it", "Ben", "thread-4411"])
    expect(whole).not.toContain(kept);
});

// witness: packages/shared/src/design/io/handedOn.ts |   for (const screen of screens) take(screen); →   for (const screen of files.keys()) take(screen);
it("DIO-HANDEDFILES: Of a design's files the ones handed on are the screens asked for, the parts they use (a part's own parts too) and its theme; breaks: a screen nobody shared and a part nobody uses go out with the link", () => {
  expect(
    Object.keys(
      handedFiles(
        new Map([
          ["home.html", "<x-hero></x-hero>"],
          ["draft.html", "<x-unused></x-unused>"],
          ["parts/hero.html", "<h1><x-mark></x-mark></h1>"],
          ["parts/mark.html", "<i>F</i>"],
          ["parts/unused.html", "<b></b>"],
          ["theme.css", "@theme {}"],
          ["design.json", "{}"],
          ["notes.txt", "ours"],
        ]),
        ["home.html"],
      ),
    ).toSorted(),
  ).toEqual(["home.html", "parts/hero.html", "parts/mark.html", "theme.css"]);
});

/** The page the folder's index goes to playing as it opens at `address`; null: it opens its canvas. */
const opensPlaying = (address: string): string | null => {
  const index = decode(SITE.get("index.html"));
  const first = index.slice(
    index.indexOf("<script>") + "<script>".length,
    index.indexOf("</script>"),
  );
  const url = new URL(address);
  let went: string | null = null;
  const now = (then: () => void) => then();
  new Function("window", "document", "location", "requestAnimationFrame", "setTimeout", first)(
    {},
    { documentElement: { classList: { add() {} }, style: {} } },
    { search: url.search, hash: url.hash, replace: (to: string) => (went = to) },
    now,
    now,
  );
  return went;
};

// witness: packages/shared/src/design/io/site.ts |   const asked = new URLSearchParams(location.search).get(${JSON.stringify(PLAY_QUERY)}); →   const asked = new URLSearchParams(location.hash.slice(1)).get(${JSON.stringify(PLAY_QUERY)});
it("DIO-PLAYADDRESS: A design's address made to open a page playing opens that page at once, and any other opens its canvas, an old link's and one holding the canvas's view among them; breaks: a link sent to open playing opens the canvas, or one sent for the canvas plays", () => {
  const link = "https://link.example/a/1";
  expect(opensPlaying(playingAddress(link, "checkout.html"))).toBe("checkout.html");
  expect(opensPlaying(playingAddress(`${link}#3600,1200,0.25`, "home.html"))).toBe("home.html");
  expect(opensPlaying(link)).toBeNull();
  expect(opensPlaying(`${link}#3600,1200,0.25`)).toBeNull();
  // A page the link does not hold: its canvas, never a page that is not there.
  expect(opensPlaying(playingAddress(link, "draft.html"))).toBeNull();
});

// witness: packages/shared/src/design/io/handedOn.ts |       Math.round((window.height / 2 - view.y) / view.zoom), →       Math.round((window.width / 2 - view.y) / view.zoom),
it("DIO-CANVASRETURNS: The address of a handed-on design's canvas holds its view as the canvas's point at the window's middle and the zoom, and gives the same view back; breaks: back from a page the canvas stands somewhere else than it was left", () => {
  const laptop = { width: 1440, height: 800 };
  const left = { zoom: 0.25, x: -180, y: 100 };
  expect(saidView(left, laptop)).toBe("3600,1200,0.25");
  expect(heardView("3600,1200,0.25", laptop)).toEqual(left);
  // In a phone's window the same point stands in the middle.
  expect(heardView("3600,1200,0.25", { width: 390, height: 700 })).toEqual({
    zoom: 0.25,
    x: -705,
    y: 50,
  });
  expect(heardView("cakes", laptop)).toBeNull();
});

// witness: packages/shared/src/design/io/handedOn.ts |     if (all >= read) →     if (all >= 0)
it("DIO-CANVASOPENS: A handed-on design's canvas opens with every screen in the window, in its middle under the corner, never above its own size; one whose screens could then not be read opens on its beginning at a size to read; breaks: a long page opens as a sliver, and a row of screens as a line of stamps on a phone", () => {
  const laptop = { width: 1440, height: 800 };
  const home = { x: 0, y: 0, width: 1440, height: 1000 };
  // Two screens side by side: all of it, 64 px of air at the sides, its middle between the
  // corner's foot (88) and the air at the window's foot.
  expect(openingView([home, { x: 1560, y: 0, width: 1064, height: 1000 }], laptop)).toEqual({
    zoom: 0.5,
    x: 64,
    y: 162,
  });
  // One phone's page: at its own size at most.
  expect(openingView([{ x: 100, y: 0, width: 390, height: 600 }], laptop)?.zoom).toBe(1);
  // One page of 9000 px: as wide as the window lets it, its top under the corner.
  expect(openingView([{ x: 0, y: 0, width: 1640, height: 9000 }], laptop)).toEqual({
    zoom: 0.8,
    x: 64,
    y: 88,
  });
  // A row of screens in a phone's window: the first fills it from 16 px but for the space after it
  // and the next one's edge (1440 and 120 in 390 px), at the top under the corner.
  expect(
    openingView([home, { x: 6560, y: 0, width: 1440, height: 1000 }], { width: 422, height: 800 }),
  ).toEqual({ zoom: 0.25, x: 16, y: 88 });
  // The same with a page drawn for a phone beside them: that page, as wide as the window.
  expect(
    openingView([home, { x: 1560, y: 0, width: 390, height: 800 }], { width: 422, height: 800 }),
  ).toEqual({ zoom: 1, x: 16 - 1560, y: 88 });
});

// witness: packages/shared/src/design/io/handedOn.ts |     if (/tailwindcss v\d/u.test(sheet[1]!)) return sheet[1]!; →     return sheet[1]!;
it("DIO-HANDEDRULES: A screen's finished rules are read out of its page as the one sheet Tailwind built, never the page's own sheet nor the source Tailwind builds from; breaks: a visitor's canvas shows its screens with a font sheet for rules, unstyled", () => {
  const page =
    '<html><head><style>@font-face{font-family:Fern}</style><style type="text/tailwindcss">@import "tailwindcss";</style><style>/*! tailwindcss v4.1.0 | MIT License */.p-8{padding:2rem}</style></head><body class="p-8"></body></html>';
  expect(builtRulesOf(page)).toBe("/*! tailwindcss v4.1.0 | MIT License */.p-8{padding:2rem}");
  expect(builtRulesOf("<html><head><style>b{color:red}</style></head></html>")).toBeNull();
});

// witness: packages/shared/src/design/io/handedOn.ts |     .filter((sheet) => sheet.startsWith("@import")) →     .filter((sheet) => !sheet.startsWith("@import"))
it("DIO-HANDEDFONTS: What a screen's styles import is read out of its page with its finished rules, the font sheets of its theme and nothing else; breaks: at a link the canvas shows a design in the wrong letters while its pages are right", () => {
  const page =
    '<html><head><style>@import url("https://fonts.example/css2?family=Fraunces");\n@import url("https://fonts.example/css2?family=Figtree");</style><style type="text/tailwindcss">@import "tailwindcss";</style><style>/*! tailwindcss v4.1.0 */.p-8{padding:2rem}</style><style>b{color:red}</style></head></html>';
  expect(importedRulesOf(page)).toBe(
    '@import url("https://fonts.example/css2?family=Fraunces");\n@import url("https://fonts.example/css2?family=Figtree");',
  );
});

// witness: packages/shared/src/design/io/site.ts | ${turns ? link(pages[index + 1], "The next page", "›") : ""} → ${turns ? link(pages[index - 1], "The next page", "›") : ""}
it("DIO-SITEWAY: Every page of a design handed on leads to the page before it, the one after it and back to all of them; breaks: a visitor on a page has no way on but the browser's back", () => {
  const home = decode(SITE.get("home.html"));
  expect(home).toContain('<a href="index.html">All pages</a>');
  expect(home).toContain('<a href="checkout.html" aria-label="The next page: Checkout">');
  expect(decode(SITE.get("checkout.html"))).toContain(
    '<a href="home.html" aria-label="The page before: Home">',
  );
});

// witness: packages/shared/src/design/io/site.ts |     return [own === undefined ? screen : { ...own, title: screen.title }]; →     return [screen];
it("DIO-SITEPHONEWAY: On a phone a design handed on goes phone page to phone page, and through a page that has none, never through the desktop page of one that has its own, each called by its page's name; breaks: a customer on a phone sees every page twice, once squeezed", () => {
  const screen = (file: string, title: string, width: number) => ({
    file,
    title,
    page: "<!doctype html>\n<html>\n<body>Page</body>\n</html>",
    place: { x: 0, y: 0, width, height: 900 },
    rules: null,
    picture: null,
  });
  const site = siteFiles({
    name: "Hearth & Hull",
    screens: [
      screen("home.html", "Home", 1440),
      screen("home-phone.html", "Home, phone", 390),
      screen("thanks.html", "Thanks", 1440),
    ],
    tailwind: new Uint8Array(),
    viewer: { script: new Uint8Array(), style: new Uint8Array() },
    design: { files: new Map(), assets: new Map(), library: null },
  });
  const narrow = (file: string) =>
    /<nav(?: class="narrow")? aria-label="This design">(.*?)<\/nav>(?![\s\S]*<nav class="narrow")/u.exec(
      decode(site.get(file)),
    )?.[1];
  expect(narrow("home-phone.html")).toContain("<b>Home</b>");
  expect(narrow("home-phone.html")).toContain(
    '<a href="thanks.html" aria-label="The next page: Thanks">',
  );
  expect(narrow("thanks.html")).toContain(
    '<a href="home-phone.html" aria-label="The page before: Home">',
  );
  expect(narrow("home.html")).toContain(
    '<a href="thanks.html" aria-label="The next page: Thanks">',
  );
});

// witness: packages/shared/src/design/io/site.ts | const page = local(screen.page) → const page = local(screen.page.replace(/<script>[\s\S]*?<\/script>/gu, ""))
it("DIO-SITERUNS: A screen in the folder runs what Play runs: the page Play loads goes out with the design's own script in it, before the folder's presses; breaks: a press that leads on once its form is complete works in Play and is dead in the folder and at a link", () => {
  const own = `document.querySelector("[data-review-button]").setAttribute("data-go", "thank-you");`;
  const { document } = composeScreen({
    text: `<!doctype html><title>Reserve</title><body><form><button data-review-button>Reserve</button></form>\n<script>${own}</script></body>`,
    design: { theme: null, parts: new Map(), code: new Map() },
    assetUrl: () => null,
    tailwind: { url: TAILWIND_FILE },
    marked: false,
    moving: true,
  });
  const home = decode(
    siteFiles({
      name: "Fernwood",
      screens: [
        {
          file: "home.html",
          title: "Reserve",
          page: document,
          place: { x: 0, y: 0, width: 1440, height: 900 },
          rules: null,
          picture: null,
        },
      ],
      tailwind: new Uint8Array(),
      viewer: { script: new Uint8Array(), style: new Uint8Array() },
      design: { files: new Map(), assets: new Map(), library: null },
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
    "ResizeObserver",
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
    class {
      observe() {}
    },
  );
  return !removed;
};

// witness: packages/shared/src/design/io/site.ts |   if (window.name === "design-over") { way.remove(); document.getElementById("design-way-room")?.remove(); return; } →   if (top !== self) { way.remove(); document.getElementById("design-way-room")?.remove(); return; }
it("DIO-SITEWAYFRAMED: A page keeps its way back in a frame that says nothing of itself, as every page at a link stands, and leaves it only in a frame named as one that holds it (a page opened over another); breaks: at a link the way back is gone from every page", () => {
  expect(wayStays("")).toBe(true);
  expect(wayStays("design-over")).toBe(false);
});

// witness: packages/shared/src/design/io/site.ts | for (const next of [...widths, ...input.leadsTo(screen)]) { → for (const next of input.leadsTo(screen)) {
it("DIO-SITESCREENS: A folder or a link holds the slides in their order, then every screen a press leads to from them and the phone page of each, followed to the end, in the canvas's order; a draft or a version nothing leads to stays out, and with no slides every screen goes", () => {
  const screens = [
    "home.html",
    "home-phone.html",
    "product.html",
    "sign-in.html",
    "thanks.html",
    "menu.html",
    "draft.html",
    "home.v2.html",
  ];
  const ways: Record<string, ReadonlyArray<string>> = {
    "home.html": ["product.html", "https://other.example"],
    "home-phone.html": ["menu.html"],
    "product.html": ["sign-in.html"],
    "sign-in.html": ["thanks.html", "home.html"],
  };
  const leadsTo = (screen: string) => ways[screen] ?? [];
  expect(siteScreens({ slides: ["product.html", "home.html"], screens, leadsTo })).toEqual({
    held: [
      "product.html",
      "home.html",
      "home-phone.html",
      "sign-in.html",
      "thanks.html",
      "menu.html",
    ],
    left: 2,
  });
  expect(siteScreens({ slides: [], screens, leadsTo })).toEqual({ held: screens, left: 0 });
  expect(
    waysNamed(
      '<a href="product.html">x</a><x-nav data-go=back></x-nav><button data-if="cart" data-else=\'empty-cart.html\' data-open="menu.html">',
    ),
  ).toEqual(["product.html", "back", "empty-cart.html", "menu.html"]);
});

// witness: packages/shared/src/design/io/site.ts |     if (screen.toLowerCase() !== "index.html") continue; →     if (screen !== "index.html") continue;
it("DIO-PAGECALLEDINDEX: A page called index.html, in any case, goes out under a name of its own beside the folder's opening page, which leads to it, and the canvas opens it there; breaks: a person's page is missing from her public link and her downloaded folder", () => {
  for (const home of ["index.html", "Index.html"]) {
    const site = siteFiles({
      name: "Shop",
      screens: [home, "cart.html"].map((file, at) => ({
        file,
        title: file === home ? "Home" : "Cart",
        page: `<!doctype html>\n<html>\n<body>${file === home ? "WELCOME" : `<a href="${home}">Home</a>`}</body>\n</html>`,
        place: { x: at * 1560, y: 0, width: 1440, height: 900 },
        rules: null,
        picture: null,
      })),
      tailwind: new Uint8Array(),
      viewer: { script: new Uint8Array(), style: new Uint8Array() },
      design: { files: new Map(), assets: new Map(), library: null },
    });
    // One file of a name on a disk that does not tell cases apart.
    const names = [...site.keys()].map((file) => file.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    const held = [...site].filter(([, bytes]) => decode(bytes).includes("WELCOME"));
    expect(held).toHaveLength(1);
    const [page] = held[0]!;
    expect(page).not.toBe("index.html");
    expect(decode(site.get("index.html"))).toContain(`<a href="${page}"`);
    expect(decode(site.get("design.js"))).toContain(`"${home}":"${page}"`);
  }
});

// witness: packages/shared/src/design/io/site.ts |   const screen = pageOf(way, (page) => Object.hasOwn(SIZES, page)); →   const screen = Object.hasOwn(SIZES, way) ? way : null;
it("DIO-WAYSASPLAY: A way in a page of the folder or the link leads where Play leads it: past `./`, a place or a query on the page it names, by an escaped name and without .html; breaks: a button to cart.html#total works in Play and does nothing in the downloaded folder", () => {
  const pages = ["home.html", "cart.html", "my cart.html"];
  const { body } = pressScripts({
    name: "Shop",
    here: "home.html",
    pages: pages.map((file) => ({ file, width: 1440, height: null, page: "" })),
  });
  // The folder's own reading of a way, as its pages run it, over its pages and their sizes.
  const reads = body.slice(body.indexOf("const screenOf"), body.indexOf("const designMemory"));
  const sizes = Object.fromEntries(pages.map((file) => [file, [1440, null]]));
  // eslint-disable-next-line no-new-func
  const leadsTo = new Function("SIZES", "ON_DEVICE", "innerWidth", `${reads}\nreturn screenOf;`)(
    sizes,
    { always: false, pages: {} },
    1440,
  ) as (way: string) => string | null;
  expect(
    [
      "cart.html#total",
      "cart.html?x=1",
      "./c%61rt.html",
      "cart",
      "my%20cart.html",
      "constructor",
      "https://other.example/cart.html",
    ].map(leadsTo),
  ).toEqual(["cart.html", "cart.html", "cart.html", "cart.html", "my cart.html", null, null]);
});
