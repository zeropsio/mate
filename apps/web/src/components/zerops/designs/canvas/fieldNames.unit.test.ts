import { expect, it } from "vite-plus/test";

import { applyEdit } from "@t3tools/shared/design/edit";
import { readScreen } from "@t3tools/shared/design/tree";

import { namesInField } from "./fieldNames";

// witness: apps/web/src/components/zerops/designs/canvas/fieldNames.ts | return new Map([...followNodes(readScreen(was), tree, inline)].filter(([, to]) => within(to))); → return followNodes(readScreen(was), tree, inline);
it("CNV-FIELDNAMES: A text field names only the inline elements still in its own line: one somebody dragged out or deleted while the person types is no element of the field, one recoloured stays; breaks: Ben goes on typing after Ana drags the bold word out of his line, every save names the bold word where it went and is refused, and the rest of his sentence is gone as the field closes", () => {
  const laid = `<title>Home</title>\n<body>\n  <p>Words <b>bold</b> here</p>\n  <div></div>\n</body>\n`;
  const tree = readScreen(laid);
  const of = (tag: string) => [...tree.nodes.values()].find((one) => one.tag === tag)!.id;
  const [bold, box] = [of("b"), of("div")];
  const named = (now: string) => {
    const field = [...readScreen(now).nodes.values()].find((one) => one.tag === "p")!.id;
    return [...namesInField(laid, now, field, [bold]).keys()];
  };
  expect([
    named(applyEdit(laid, { kind: "move", nodes: [bold], parent: box, index: 0 })!.text),
    named(applyEdit(laid, { kind: "remove", nodes: [bold] })!.text),
    named(applyEdit(laid, { kind: "style", nodes: [bold], set: { color: "#ff0000" } })!.text),
  ]).toEqual([[], [], [bold]]);
});
