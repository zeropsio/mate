import { unzipSync } from "fflate";
import { expect, it } from "vite-plus/test";

import { siteFiles, zipSite } from "./site.ts";

const MATE = "https://mate.example/api/assets/token/design/assets/hero.png?sig=1";
const decode = (bytes: Uint8Array | undefined) => new TextDecoder().decode(bytes);

const SITE = siteFiles({
  name: "Fernwood",
  screens: [
    {
      file: "home.html",
      title: "Home",
      body: `<body class="p-8"><img src="${MATE}"><img src="${MATE}"><a data-go="checkout.html">Buy</a></body>`,
      css: `.hero{background:url("${MATE}")}`,
      theme: "dark",
      preview: new Uint8Array([1]),
    },
    {
      file: "checkout.html",
      title: "Checkout",
      body: "<body>Pay</body>",
      css: "",
      theme: null,
      preview: null,
    },
  ],
  pictures: [
    { url: MATE, bytes: new Uint8Array([137, 80]), extension: "png" },
    { url: MATE, bytes: new Uint8Array([137, 80]), extension: "png" },
  ],
});

// witness: packages/shared/src/design/io/site.ts | for (const [url, file] of named) out = out.replaceAll(url, file); → for (const [url, file] of named) out = out.replace(url, file);
it("DIO-SITE: A design handed on is a folder that works from disk: each screen a page under its own file name with its pictures as files, named once, no Mate address left in it, and its presses carried", () => {
  expect([...SITE.keys()].toSorted()).toEqual([
    "assets/picture-1.png",
    "checkout.html",
    "home.html",
    "index.html",
    "previews/home.png",
  ]);
  const home = decode(SITE.get("home.html"));
  expect(home).not.toContain("mate.example");
  expect(home).toContain('<img src="assets/picture-1.png"><img src="assets/picture-1.png">');
  expect(home).toContain('.hero{background:url("assets/picture-1.png")}');
  expect(home).toContain('<html lang="en" data-theme="dark">');
  expect(home).toMatch(
    /<a data-go="checkout.html">Buy<\/a><script>const SIZES = \{"home.html":\[480,null\],"checkout.html":\[480,null\]\};\naddEventListener\("click"/u,
  );
  expect(Object.keys(unzipSync(zipSite(SITE))).toSorted()).toEqual([...SITE.keys()].toSorted());
});

// witness: packages/shared/src/design/io/site.ts | const cards = input.screens → const cards = [...input.screens].reverse()
it("DIO-SITEINDEX: A design handed on opens on an index of its screens in their order, each a link to its page with its picture", () => {
  const index = decode(SITE.get("index.html"));
  expect(index).toContain("<title>Fernwood</title>");
  expect([...index.matchAll(/<a href="([^"]+)">/gu)].map((match) => match[1])).toEqual([
    "home.html",
    "checkout.html",
  ]);
  expect(index).toContain('<img src="previews/home.png" alt=""><span>Home</span>');
});
