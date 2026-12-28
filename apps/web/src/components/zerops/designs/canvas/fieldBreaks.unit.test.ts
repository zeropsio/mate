// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { designMates } from "@t3tools/client-runtime/data/fixtures";
import { readScreen } from "@t3tools/shared/design/tree";

import { createDesignSession, DesignSessionContext, type FramePort } from "../designSession";
import type { FromFrame } from "../frame/protocol";
import type { DesignSource } from "../source";
import { TextEditor } from "./TextEditor";

const HOME = "home.html";
const turns = async () => {
  for (let turn = 0; turn < 80; turn += 1) await Promise.resolve();
};
const pageOf = (heading: string) =>
  `<title>Home</title>\n<body>\n  <h1>${heading}</h1>\n  <p>Fig</p>\n</body>\n`;
const headingOf = (text: string) => /<h1>(.*)<\/h1>/u.exec(text)?.[1] ?? null;

/**
 * Ana's canvas on a page whose heading is `heading`: she opens the heading's field, its frame says
 * it holds `typed` (the frame names the heading's own elements by their nodes), and she leaves.
 * What the page then holds, what the canvas said, and the page after one undo.
 */
async function written(heading: string, ...typed: ReadonlyArray<string>) {
  const juno = designMates({ [HOME]: pageOf(heading) }, ["juno"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  }).get("juno")!;
  const source = (): DesignSource => ({
    path: "app/design/home",
    state: "live",
    files: juno.files(),
    assets: new Map(),
    mayEdit: true,
    hands: [],
    order: { seat: juno.seat, clock: juno.clock() },
    write: juno.write,
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const store = createDesignSession(source());
  store.getState().sync(source());
  juno.listen(() => store.getState().sync(source()));
  let say: (message: Extract<FromFrame, { readonly kind: "typed" | "key" }>) => void = () => {};
  const port: FramePort = {
    post: () => {},
    hit: () => Promise.resolve([]),
    looks: () => Promise.resolve([]),
    page: () => Promise.resolve(null),
    still: () => Promise.resolve(null),
    focus: () => {},
    typing: (listener) => {
      say = listener;
      return () => {};
    },
    drawn: () => null,
  };
  store.getState().registerFrame(HOME, port);
  const root = createRoot(document.createElement("div"));
  await act(async () =>
    root.render(
      createElement(DesignSessionContext.Provider, { value: store }, createElement(TextEditor)),
    ),
  );
  const said: string[] = [];
  store.subscribe((state) => {
    const line = state.notice?.text;
    if (line !== undefined && said.at(-1) !== line) said.push(line);
  });
  for (const words of typed) {
    const text = store.getState().files.get(HOME)!.text;
    const node = [...readScreen(text).nodes.values()].find((one) => one.tag === "h1")!.id;
    await act(async () => {
      store.getState().setEditingText({ screen: HOME, node });
      await turns();
    });
    // As the frame says the field: first as it opened, its own elements named by their nodes.
    let named = Number(node.slice(1));
    const opened = headingOf(text)!.replace(
      /<(br|em)>/gu,
      (_, tag: string) => `<${tag} data-node="n${String(++named)}">`,
    );
    say({ kind: "typed", laid: 0, html: opened, seq: 1, caret: 0 });
    say({ kind: "typed", laid: 0, html: words, seq: 2, caret: 0 });
    await act(async () => {
      store.getState().setEditingText(null);
      await turns();
    });
  }
  const left = headingOf(juno.files().get(HOME)!.text);
  for (let field = 0; field < typed.length; field += 1)
    await act(async () => {
      store.getState().undoChange();
      await turns();
    });
  return { left, said, undone: headingOf(juno.files().get(HOME)!.text) };
}

// witness: apps/web/src/components/zerops/designs/canvas/TextEditor.tsx |       if (child.tagName === "BR") push({ break: true }); →       if (child.tagName === "BR") push(node ? { node, runs: [] } : { break: true });
it("CNV-FIELDBREAKS: Ana writes in a heading with line breaks in it, an agent's or her own, and leaves: the heading holds what stood in her field, every word and every break, nothing is said, and one undo gives it back as it was; breaks: her word and the break are gone and the canvas says the words could not be put in place", async () => {
  const rows = [
    // An agent's break, the word before it changed.
    [
      "Wake above<br>the clouds",
      'Sleep above<br data-node="n2">the clouds',
      "Sleep above<br>the clouds",
    ],
    // A break of her own typed in.
    ["Sleep abovethe clouds", "Wake above<br>the clouds", "Wake above<br>the clouds"],
    // Two breaks, a word after the second changed.
    [
      "One<br>two<br>three",
      'One<br data-node="n2">two<br data-node="n3">four',
      "One<br>two<br>four",
    ],
    // A break at the end kept.
    ["Wake above<br>", 'Sleep above<br data-node="n2">', "Sleep above<br>"],
    // A break of her own typed in, then her first word written anew in a second field.
    [
      "Sleep abovethe clouds",
      ["Wake above<br>the clouds", 'Sleeping above<br data-node="n2">the clouds'],
      "Sleeping above<br>the clouds",
    ],
    // Typed over the break itself: it goes.
    ["Wake above<br>the clouds", "Wake above the clouds", "Wake above the clouds"],
    // A word in an <em> beside a break.
    [
      "Wake <em>above</em><br>the clouds",
      'Sleep <em data-node="n2">above</em><br data-node="n3">the clouds',
      "Sleep <em>above</em><br>the clouds",
    ],
  ] as const;
  const seen: Array<unknown> = [];
  for (const [heading, typed] of rows) {
    const { left, said, undone } = await written(
      heading,
      ...(typeof typed === "string" ? [typed] : typed),
    );
    seen.push([left, said, undone]);
  }
  expect(seen).toEqual(rows.map(([heading, , left]) => [left, [], heading]));
});
