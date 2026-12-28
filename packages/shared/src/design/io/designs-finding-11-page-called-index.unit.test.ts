import { expect, it } from "vite-plus/test";
import { siteFiles } from "./site.ts";
import { siteForLink } from "./linkSite.ts";
import { waysNamed } from "./ways.ts";
const scr = (file: string, title: string, body: string) => ({ file, title, page: "<!doctype html>\n<html>\n<head></head>\n<body>" + body + "</body>\n</html>", place: { x: 0, y: 0, width: 1440, height: 900 }, rules: null, picture: null });
const make = (home: string) => siteFiles({ name: "Shop", screens: [scr(home, "Home", "WELCOME PAGE"), scr("cart.html", "Cart", '<a href="' + home + '">Back home</a>')],
  tailwind: new Uint8Array([1]), viewer: { script: new Uint8Array([1]), style: new Uint8Array([2]) },
  design: { files: new Map([[home, "<body>WELCOME PAGE</body>"], ["cart.html", "<body>Cart</body>"]]), assets: new Map(), library: null } });
const text = (b?: Uint8Array) => new TextDecoder().decode(b);
for (const home of ["home.html", "index.html", "Index.html"]) it("start page called " + home, () => {
  const site = siteForLink(make(home)).files;
  const pages = [...site.entries()].filter(([f]) => f.endsWith(".html"));
  const index = text(site.get("index.html"));
  const holds = pages.filter(([, b]) => text(b).includes("WELCOME PAGE</body>") || /<body>WELCOME PAGE/.test(text(b))).map(([f]) => f);
  expect({ files: pages.map(([f]) => f).sort(), wherePageIs: holds, indexIsFrontPage: index.includes('id="design-opening"'), indexLinks: [...index.matchAll(/<a href="([^"]*)"/g)].map((m) => m[1]), cartLinks: waysNamed(text(site.get("cart.html"))) }).toMatchObject({ files: ["index.html", home, "cart.html"].sort(), wherePageIs: [home], indexIsFrontPage: true });
});
