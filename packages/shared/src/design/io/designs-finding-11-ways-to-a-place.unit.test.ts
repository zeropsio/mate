import { expect, it } from "vite-plus/test";
import { htmlFile } from "./htmlOut.ts";
import { pressOf, screenOf } from "./play.ts";
import { pressScripts } from "./site.ts";
import { toReact } from "./react.ts";
const screens = ["home.html", "cart.html", "my cart.html"];
// The folder's and the link's own reader of an address, cut out of the script their pages run.
const { body } = pressScripts({ name: "Shop", here: "home.html", pages: screens.map((file) => ({ file, width: 1440, height: null, page: "" })) });
const src = body.slice(body.indexOf("const SIZES"), body.indexOf("const MARK")) + body.slice(body.indexOf("const screenOf"), body.indexOf("const designMemory"));
const folder = new Function("innerWidth", src + "\nreturn screenOf;")(1440) as (way: string) => string | null;
const html = (markup: string) => /<(?:a|button)[^>]*>/.exec(htmlFile({ title: "Home", css: "", theme: null, body: "<body>" + markup + "</body>", way: (to) => new Map(screens.map((s) => [s, s])).get(to.toLowerCase()) ?? null }))![0];
const react = (markup: string) => /<(?:a|button)[^>]*>/.exec(toReact({ name: "Home", markup: "<body>" + markup + "</body>", parts: new Map(), theme: null }))![0];
for (const [attr, way] of [["data-go","cart.html"],["data-go","cart"],["data-go","./cart.html"],["data-go","cart#total"],["data-go","cart.html#total"],["data-go","cart.html?x=1"],["data-go","./c%61rt.html"],["data-go","my%20cart.html"],["data-go","my cart.html"],["href","cart.html"],["href","cart"],["href","cart.html#total"],["href","my%20cart.html"],["href","cart.html?x=1"]] as const) {
  it(attr + "=" + way, () => {
    const tag = attr === "href" ? "a" : "button";
    const markup = "<" + tag + " " + attr + '="' + way + '">Go</' + tag + ">";
    const play = pressOf(tag, new Map([[attr, way]]), screens) as any;
    const h = html(markup);
    const handed = /="([^"]*)"/.exec(h)?.[1] ?? null;
    expect({ play: play?.screen ?? null, folder: folder(way), html: handed === null ? null : folder(handed) }).toEqual({ play: play?.screen, folder: play?.screen, html: play?.screen });
  });
}
