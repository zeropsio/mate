import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { transformWithOxc } from "vite-plus";
import { expect, it } from "vite-plus/test";
import { conditionHolds, readCondition } from "@t3tools/shared/design/io/conditions";
import { toReact } from "@t3tools/shared/design/io/react";

/** What Play decides: the condition over the values a form would send (`conditionsRuntime`'s read). */
const play = (written: string, values: ReadonlyArray<string>) => conditionHolds(readCondition((n) => (n === "data-if" ? written : null))!, values);
const draw = async (markup: string, props: Record<string, string> = {}) => {
  const module = toReact({ name: "Home", markup: "<body>" + markup + "</body>", parts: new Map(), theme: null });
  const code = (await transformWithOxc(module, "home.tsx", { lang: "tsx", jsx: { runtime: "classic" } } as never)).code
    .replace(/^import .*$/gmu, "").replace(/export default function (\w+)/u, "return function $1").replace(/^export /gmu, "");
  const Screen = new Function("React", "useState", "useId", code)(React, React.useState, React.useId) as React.FC;
  return { module, html: renderToStaticMarkup(React.createElement(Screen, props)) };
};
it("two boxes of one name, only free ticked, a line shown if plan=pro", async () => {
  const { html } = await draw('<input type="checkbox" name="plan" value="free" checked><input type="checkbox" name="plan" value="pro"><p data-if="plan=pro">Pro terms</p>');
  expect({ react: html.includes("Pro terms"), ticked: (html.match(/checked=""/g) ?? []).length }).toEqual({ react: play("plan=pro", ["free"]), ticked: 1 });
});
it("two boxes of one name, a line shown if any is ticked", async () => {
  const { html } = await draw('<input type="checkbox" name="extras" value="milk" checked><input type="checkbox" name="extras" value="sugar"><p data-if="extras">Extras</p>');
  expect({ line: html.includes("Extras"), ticked: (html.match(/checked=""/g) ?? []).length }).toEqual({ line: true, ticked: 1 });
});
it("a value of another page in other case", async () => {
  const { html } = await draw('<p data-if="plan=PRO">Pro terms</p>', { plan: "pro" });
  expect(html.includes("Pro terms")).toBe(play("plan=PRO", ["pro"]));
});
it("radios, a box alone, a select, a text field agree", async () => {
  const r = await draw('<input type="radio" name="plan" value="free" checked><input type="radio" name="plan" value="pro"><p data-if="plan=pro">A</p><input type="checkbox" name="gift" value="yes"><p data-if="gift=yes">B</p><select name="size"><option>S</option><option selected>M</option></select><p data-if="size=m">C</p><input name="who" value="Ana "><p data-if="who=ana">D</p>');
  expect(["A","B","C","D"].map((w) => r.html.includes("<p>" + w + "</p>"))).toEqual([play("plan=pro", ["free"]), play("gift=yes", []), play("size=m", ["M"]), play("who=ana", ["Ana "])]);
});
