// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { designMates } from "@t3tools/client-runtime/data/fixtures";
import { readScreen } from "@t3tools/shared/design/tree";
import type { WordMark } from "@t3tools/shared/design/wordMarks";

import {
  createDesignSession,
  DesignSessionContext,
  type CanvasTool,
  type ColumnPage,
  type FramePort,
} from "../designSession";
import type { FromFrame, ToFrame } from "../frame/protocol";
import type { DesignSource } from "../source";
import { Popover, PopoverPopup } from "~/components/ui/popover";

import { holdStage, keysAfterField, keysToOpenText, keyToWords } from "./canvasFocus";
import { lookOnChoice, TextEditor } from "./TextEditor";

const HOME = "home.html";
const turns = async () => {
  for (let turn = 0; turn < 80; turn += 1) await Promise.resolve();
};
type Said = Extract<FromFrame, { readonly kind: "typed" | "key" | "mark" | "link" }>;

/** What the frame says it holds after laying a take: tags and words, each element by its name. */
const saidBack = (html: string) => {
  const template = document.createElement("template");
  template.innerHTML = html;
  const tags = (parent: Node): string =>
    Array.from(parent.childNodes)
      .map((child) => {
        if (!(child instanceof Element)) return (child.nodeValue ?? "").replace(/&/gu, "&amp;");
        const tag = child.tagName.toLowerCase();
        const name = child.getAttribute("data-node");
        const named = name === null ? "" : ` data-node="${name}"`;
        return tag === "br" ? `<br${named}>` : `<${tag}${named}>${tags(child)}</${tag}>`;
      })
      .join("");
  return tags(template.content);
};

/**
 * Ana's open field on a heading of `look` reading "Sleep above / the clouds", "above" chosen, the
 * frame laying every take as a frame does: each press (a key's look, or the panel's) and the
 * heading as her Mate holds it after it, then after she leaves.
 */
async function pressed(
  look: string,
  presses: ReadonlyArray<
    | WordMark
    | readonly [number, WordMark]
    /** What the field holds after she types, as the browser leaves it. */
    | { readonly typed: (holding: string) => string }
    /** Her words lose the keys (another window, the panel): the frame says left. */
    | { readonly left: true }
    /** A key pressed where the keys are now, and the same key reaching the canvas anyway. */
    | { readonly key: string }
    /** A key her words give the canvas (⌘ and it): the frame says it is the canvas's. */
    | { readonly given: string }
    /** Another tool taken, from its press or its menu, or another page of the column. */
    | { readonly tool: CanvasTool }
    | { readonly column: ColumnPage }
  >,
) {
  const page = `<title>Home</title>\n<body>\n  <h1${look}>Sleep above<br>the clouds</h1>\n</body>\n`;
  const juno = designMates({ [HOME]: page }, ["juno"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  }).get("juno")!;
  // What every reading of her Mate's design holds alike; its files and order are read anew.
  const alike = {
    path: "app/design/home",
    state: "live" as const,
    assets: new Map(),
    mayEdit: true,
    hands: [],
    putAsset: () => Promise.reject(new Error("no pictures here")),
  };
  const source = (): DesignSource => ({
    ...alike,
    files: juno.files(),
    order: { seat: juno.seat, clock: juno.clock() },
    write: juno.write,
  });
  const posted: Array<ToFrame> = [];
  let say: (message: Said) => void = () => {};
  const none = () => Promise.resolve(null);
  const frameElement = document.createElement("iframe");
  frameElement.tabIndex = 0;
  document.body.append(frameElement);
  const port: FramePort = {
    typing: (listener) => {
      say = listener;
      return () => {};
    },
    post: (message) => void posted.push(message),
    // Its frame takes the keys back, as an iframe does.
    focus: () => frameElement.focus(),
    drawn: () => null,
    hit: () => Promise.resolve([]),
    looks: () => Promise.resolve([]),
    page: none,
    still: none,
  };
  const store = createDesignSession(source());
  store.getState().sync(source());
  juno.listen(() => store.getState().sync(source()));
  store.getState().registerFrame(HOME, port);
  const shell = document.createElement("div");
  document.body.append(shell);
  const root = createRoot(shell);
  // What a real browser and the room around the canvas do that a stand-in frame does not: a key
  // goes up through the document (the canvas hears it there unless something stops it), and Enter
  // or Escape in a field gives the canvas the keys a moment later (`keysAfterField`).
  const stage = document.createElement("div");
  stage.tabIndex = -1;
  document.body.append(stage);
  const reached: Array<string> = [];
  const heard = (event: KeyboardEvent) => {
    if (event.target instanceof Element && event.target.closest("[data-canvas-chrome]"))
      reached.push(event.key);
  };
  // The keys given back go to the canvas, and on to the words of an open text, as the room does;
  // a key that reaches the canvas while a text is open is her words' (`keyToWords`), else the
  // canvas acts on what is chosen.
  const home = () => stage.focus();
  const capture = (event: KeyboardEvent) => keysAfterField(event, home, queueMicrotask);
  const giveTextKeys = keysToOpenText(store, stage);
  const letStage = holdStage(store, stage);
  const acted: Array<string> = [];
  const canvasKey = (event: KeyboardEvent) => {
    if (!keyToWords(store, stage, event)) acted.push(event.key);
  };
  stage.addEventListener("keydown", canvasKey);
  document.addEventListener("keydown", heard);
  document.addEventListener("keydown", capture, true);
  await act(async () =>
    root.render(
      createElement(
        DesignSessionContext.Provider,
        { value: store },
        createElement(TextEditor),
        // A picker the panel opens, where the document puts it: outside the panel.
        createElement(
          Popover,
          { open: true },
          createElement(PopoverPopup, null, createElement("input", { "aria-label": "Hex" })),
        ),
      ),
    ),
  );
  const heading = () => /<h1[^>]*>(.*)<\/h1>/u.exec(juno.files().get(HOME)!.text)?.[1];
  const node = [...readScreen(page).nodes.values()].find((one) => one.tag === "h1")!.id;
  await act(async () => {
    store.getState().setEditingText({ screen: HOME, node });
    await turns();
  });
  const tell = (message: Said) =>
    act(async () => {
      say(message);
      await turns();
    });
  const bold = look.includes("font-bold");
  const base = { "font-weight": bold ? "700" : "400", "font-style": "normal" };
  const br = [...readScreen(page).nodes.values()].find((one) => one.tag === "br")!.id;
  let holding = `Sleep above<br data-node="${br}">the clouds`;
  let seq = 0;
  const seen: Array<string | undefined> = [];
  for (const one of presses) {
    if ("given" in one) {
      await tell({
        kind: "key",
        key: one.given,
        code: "",
        shift: false,
        alt: false,
        meta: true,
        ctrl: false,
      });
      seen.push(`canvas acted on ${acted.join(" ") || "nothing"}`);
      acted.length = 0;
      continue;
    }
    if ("tool" in one || "column" in one) {
      await act(async () => {
        if ("tool" in one) store.getState().setTool(one.tool);
        else store.getState().setColumnPage(one.column);
        await turns();
      });
      seen.push(`${store.getState().editingText === null ? "closed" : "open"}: ${heading()}`);
      continue;
    }
    if ("key" in one) {
      const where = () =>
        document.activeElement === frameElement
          ? "her words"
          : document.activeElement === stage
            ? "the canvas"
            : "elsewhere";
      const before = where();
      const sent = posted.length;
      await act(async () => {
        stage.dispatchEvent(
          new KeyboardEvent("keydown", { key: one.key, bubbles: true, cancelable: true }),
        );
        await turns();
      });
      seen.push(
        [
          `keys at ${before}, then ${where()}`,
          `canvas acted on ${acted.join(" ") || "nothing"}`,
          `her words got ${
            posted
              .slice(sent)
              .map((message) => message.kind)
              .join(" ") || "nothing"
          }`,
          store.getState().editingText === null ? "text closed" : "text open",
          heading() ?? "",
        ].join("; "),
      );
      acted.length = 0;
      continue;
    }
    if ("left" in one) {
      seq += 1;
      await tell({
        kind: "typed",
        laid: 0,
        html: holding,
        seq,
        caret: 11,
        anchor: 6,
        done: "left",
      });
      seen.push(heading());
      continue;
    }
    if ("typed" in one) {
      holding = one.typed(holding);
      seq += 1;
      await tell({ kind: "typed", laid: 0, html: holding, seq, caret: 6 });
      seen.push(heading());
      continue;
    }
    const [from, mark] = Array.isArray(one) ? one : [6, one as WordMark];
    seq += 1;
    await tell({ kind: "typed", laid: 0, html: holding, seq, caret: 11, anchor: from });
    if ("toggle" in mark) await tell({ kind: "mark", toggle: mark.toggle, base });
    else if (mark.property === "link") {
      // ⌘K, then the card: what she writes, and Enter; or Remove.
      let missing = false;
      await tell({ kind: "link", box: { x: 40, y: 40, width: 80, height: 20 } });
      // The card takes the keys: the frame says its words lost them, as a frame does.
      seq += 1;
      await tell({
        kind: "typed",
        laid: 0,
        html: holding,
        seq,
        caret: 11,
        anchor: from,
        done: "left",
      });
      await act(async () => {
        const field = shell.querySelector<HTMLInputElement>(
          "input[aria-label='Where the words lead']",
        );
        if (field === null) {
          missing = true;
          return;
        }
        if (mark.value === null)
          [...shell.querySelectorAll("button")]
            .find((one) => one.textContent === "Remove")
            ?.click();
        else {
          const key = (code: string, name: string, meta = false) =>
            field.dispatchEvent(
              new KeyboardEvent("keydown", {
                key: name,
                code,
                metaKey: meta,
                bubbles: true,
                cancelable: true,
              }),
            );
          key("KeyA", "a", true);
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
            field,
            mark.value,
          );
          field.dispatchEvent(new Event("input", { bubbles: true }));
          // Enter: the browser submits the form the field is in, unless the key was stopped.
          if (key("Enter", "Enter")) field.form!.requestSubmit();
        }
        await turns();
      });
      const card = shell.querySelector<HTMLInputElement>(
        "input[aria-label='Where the words lead']",
      );
      seen.push(
        missing
          ? "no card"
          : [
              shell.querySelector("[data-slot=text], p")?.textContent ?? "",
              card === null ? "" : `card stays with “${card.value}”`,
              reached.length === 0 ? "" : `keys reached the canvas: ${reached.join(" ")}`,
            ]
              .filter(Boolean)
              .join("; "),
      );
      reached.length = 0;
    } else {
      // A press into the panel's picker: the keys go there, and the frame says its words lost them.
      await act(async () =>
        document.querySelector<HTMLInputElement>("input[aria-label='Hex']")!.focus(),
      );
      seq += 1;
      await tell({
        kind: "typed",
        laid: 0,
        html: holding,
        seq,
        caret: 11,
        anchor: from,
        done: "left",
      });
      await act(async () => {
        lookOnChoice(store, mark, { ...base, color: "#000000" });
        await turns();
      });
      // A weight chosen in a list: the list closes, its item gone with the keys, and the room
      // gives them to the canvas, as a real browser and the room do.
      if (mark.property === "font-weight")
        await act(async () => {
          (document.activeElement as HTMLElement | null)?.blur();
          stage.focus();
          await turns();
        });
    }
    const take = posted.findLast((message) => message.kind === "text-take");
    if (take?.kind === "text-take" && take.seq === seq) {
      holding = saidBack(take.html);
      seq += 1;
      await tell({
        kind: "typed",
        laid: 0,
        html: holding,
        seq,
        caret: 11,
        anchor: from,
        took: true,
      });
    }
    seen.push(heading());
  }
  await act(async () => {
    store.getState().setEditingText(null);
    await turns();
  });
  document.removeEventListener("keydown", heard);
  document.removeEventListener("keydown", capture, true);
  stage.removeEventListener("keydown", canvasKey);
  giveTextKeys();
  letStage();
  // Nothing of it stays in the document the next cases share.
  await act(async () => root.unmount());
  shell.remove();
  stage.remove();
  frameElement.remove();
  return { seen, left: heading() };
}

// witness: apps/web/src/components/zerops/designs/canvas/TextEditor.tsx | while (taken.has(`~${String(fresh)}`)) fresh += 1; →
it("CNV-FIELDLOOKS: Ana chooses a word in her open heading and presses ⌘B, then ⌘I and ⌘U on it, or a colour of the panel, or ⌘B over it and the word beside it; each press puts its look on what stands there and keeps the ones before, in a bold heading as in a plain one, and her field leaves the heading as the presses made it; breaks: her second look writes the first one again in place of its own", async () => {
  const B = { toggle: "bold" } as const;
  const I = { toggle: "italic" } as const;
  const U = { toggle: "underline" } as const;
  const bold = ' class="font-bold"';
  const normal = '<span class="font-normal">above</span>';
  expect(await pressed(bold, [B, I, U])).toEqual({
    seen: [
      `Sleep ${normal}<br>the clouds`,
      `Sleep <em>${normal}</em><br>the clouds`,
      `Sleep <u><em>${normal}</em></u><br>the clouds`,
    ],
    left: `Sleep <u><em>${normal}</em></u><br>the clouds`,
  });
  const primary = { property: "color", value: "var(--color-primary)" } as const;
  expect(await pressed(bold, [B, primary])).toEqual({
    seen: [
      `Sleep ${normal}<br>the clouds`,
      'Sleep <span class="font-normal text-primary">above</span><br>the clouds',
    ],
    left: 'Sleep <span class="font-normal text-primary">above</span><br>the clouds',
  });
  expect(await pressed(bold, [B, [0, B]])).toEqual({
    seen: [`Sleep ${normal}<br>the clouds`, "Sleep above<br>the clouds"],
    left: "Sleep above<br>the clouds",
  });
  expect(await pressed("", [B, I])).toEqual({
    seen: [
      "Sleep <strong>above</strong><br>the clouds",
      "Sleep <em><strong>above</strong></em><br>the clouds",
    ],
    left: "Sleep <em><strong>above</strong></em><br>the clouds",
  });
});

// witness: apps/web/src/components/zerops/designs/canvas/TextEditor.tsx | if (message.done === "left" && !textEnds({ kind: "left" })) { → if (false) {
it("CNV-FIELDLINK: Ana chooses a word in her open heading, presses ⌘K, the card taking the keys from her words and her heading staying open, chooses all in the card's field and writes a bare web address, Enter; then presses ⌘K on it again and takes the link off; no key of hers reaches the canvas; breaks: the card goes with her heading the moment it takes the keys, and no link can be written", async () => {
  const to = (value: string | null) => ({ property: "link", value }) as const;
  const { seen } = await pressed("", [to("example.com"), to(null)]);
  expect(seen).toEqual([
    "",
    'Sleep <a href="https://example.com" class="underline">above</a><br>the clouds',
    "",
    "Sleep above<br>the clouds",
  ]);
});

// witness: apps/web/src/components/zerops/designs/canvas/LinkCard.tsx | {refused === null ? null : <Text variant="note">{refused}</Text>} → {null}
it("CNV-FIELDLINKREFUSED: Ana writes a script's address in the link card and presses Enter: the card stays with what she wrote and says under it why, her heading open and nothing put on; breaks: Enter gives the canvas the keys, the card and her heading close without a word", async () => {
  const { seen } = await pressed("", [{ property: "link", value: "javascript:alert(1)" }]);
  expect(seen).toEqual([
    "That is no web address, mail address or page of this design.; card stays with “javascript:alert(1)”",
    "Sleep above<br>the clouds",
  ]);
});

// witness: apps/web/src/components/zerops/designs/canvas/TextEditor.tsx | if (inner.length === 0 && run.kept !== true && heldWords.has(run.node)) return []; → if (false) return [];
it("CNV-FIELDEMPTIED: Ana bolds a word in her open heading, then deletes all its words, the browser leaving the bold element empty: when she leaves, the heading holds no empty element where her word was; breaks: an empty `<strong>` stays in the page where her word was", async () => {
  const emptied = (holding: string) => holding.replace(/(<strong[^>]*>)above(<\/strong>)/u, "$1$2");
  const { left } = await pressed("", [{ toggle: "bold" }, { typed: emptied }]);
  expect(left).toBe("Sleep <br>the clouds");
});

// witness: apps/web/src/components/zerops/designs/canvas/textEnds.ts |       return false; →       return true;
it("CNV-FIELDPANELWORD: Ana chooses a word in her open heading, picks a weight from the panel's list, then a colour from its picker: both go on that word alone, her heading open and the word chosen between the two; breaks: the list closing gives the canvas the keys and shuts her heading, and the colour goes on all its words or nowhere", async () => {
  const weight = { property: "font-weight", value: "600" } as const;
  const colour = { property: "color", value: "var(--color-primary)" } as const;
  expect(await pressed("", [weight, colour])).toEqual({
    seen: [
      'Sleep <span class="font-semibold">above</span><br>the clouds',
      'Sleep <span class="font-semibold text-primary">above</span><br>the clouds',
    ],
    left: 'Sleep <span class="font-semibold text-primary">above</span><br>the clouds',
  });
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |             ? { tool, editingText: null } → ? { tool }
it("CNV-FIELDTOOL: Ana types in her open heading and takes another tool, by its press or from a menu of tools, or opens another page of the column: her heading ends, what she typed saved; taking the tool she has ends nothing; breaks: the shapes' menu leaves her heading open under the tool she took", async () => {
  const laid = (holding: string) => holding;
  const typed = (holding: string) => holding.replace("Sleep above", "Sleep above all");
  const saved = "Sleep above all<br>the clouds";
  expect(
    (await pressed("", [{ typed: laid }, { typed }, { tool: "move" }, { tool: "rectangle" }])).seen,
  ).toEqual([
    "Sleep above<br>the clouds",
    "Sleep above<br>the clouds",
    "open: Sleep above<br>the clouds",
    `closed: ${saved}`,
  ]);
  expect(
    (await pressed("", [{ typed: laid }, { typed }, { column: "variables" }])).seen.at(-1),
  ).toBe(`closed: ${saved}`);
});

// witness: apps/web/src/components/zerops/designs/canvas/canvasFocus.ts |   if (open === null) return false; →   return false;
it("CNV-FIELDLISTKEY: Ana chooses a word in her open heading, picks a weight from the panel's list, and presses ⌫: the list closing gave the canvas the keys and they went on to her words, and a ⌫ that reaches the canvas anyway goes to her words, never to the heading; a key her words give the canvas (⌘0, its zoom) still acts there; Escape there ends her text as in her words; breaks: one ⌫ deletes the whole heading she was styling", async () => {
  const weight = { property: "font-weight", value: "600" } as const;
  const bold = 'Sleep <span class="font-semibold">above</span><br>the clouds';
  const { seen } = await pressed("", [
    weight,
    { given: "0" },
    { key: "Backspace" },
    { key: "Escape" },
  ]);
  expect(seen).toEqual([
    bold,
    "canvas acted on 0",
    `keys at her words, then her words; canvas acted on nothing; her words got text-delete; text open; ${bold}`,
    `keys at her words, then the canvas; canvas acted on nothing; her words got text-edit; text closed; ${bold}`,
  ]);
});

// witness: apps/web/src/components/zerops/designs/canvas/TextEditor.tsx | if (message.done === "left" && !textEnds({ kind: "left" })) { → if (message.done === "left" && false) {
it("CNV-FIELDLEFT: Ana types in her open heading and her words lose the keys (she goes to another window, or into the panel): what she typed is saved at once, the heading stays open, and her next ⌘B on the word she chose bolds it; breaks: a closed laptop costs her sentence, or the heading shuts and her ⌘B goes nowhere", async () => {
  const typed = (holding: string) => holding.replace("Sleep above", "Sleep above all");
  // The frame first says the words as they were laid, then what she typed.
  const laid = (holding: string) => holding;
  const { seen } = await pressed("", [
    { typed: laid },
    { typed },
    { left: true },
    { toggle: "bold" },
  ]);
  expect(seen).toEqual([
    "Sleep above<br>the clouds",
    "Sleep above<br>the clouds",
    "Sleep above all<br>the clouds",
    "Sleep <strong>above</strong> all<br>the clouds",
  ]);
});
