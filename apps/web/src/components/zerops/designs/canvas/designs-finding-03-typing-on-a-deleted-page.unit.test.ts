// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";
import { designMates, type DesignMate } from "@t3tools/client-runtime/data/fixtures";
import { readScreen } from "@t3tools/shared/design/tree";
import { createDesignSession, DesignSessionContext, type DesignSessionStore, type FramePort } from "../designSession";
import type { FromFrame } from "../frame/protocol";
import type { DesignSource } from "../source";
import { TextEditor } from "./TextEditor";

const HOME = "home.html", B = "b.html";
const page = (...w: string[]) => `<title>P</title>\n<body>\n${w.map((one) => `  <p>${one}</p>\n`).join("")}</body>\n`;
type Typed = Extract<FromFrame, { readonly kind: "typed" | "key" }>;
const turns = async () => { for (let t = 0; t < 80; t += 1) await Promise.resolve(); };
function canvas(mate: DesignMate, seat: string) {
  const source = (): DesignSource => ({ path: "app/design/shop", state: "live", files: mate.files(), assets: new Map(), mayEdit: true, hands: [],
    order: { seat: mate.seat, clock: mate.clock() }, write: mate.write, putAsset: () => Promise.reject(new Error("no")) });
  const store = createDesignSession(source());
  store.getState().sync(source());
  store.getState().setPerson(seat, seat);
  mate.listen(() => store.getState().sync(source()));
  return store;
}
async function fieldOn(store: DesignSessionStore, screen: string) {
  const text = store.getState().files.get(screen)!.text;
  const line = [...readScreen(text).nodes.values()].find((one) => one.text === "Come")!.id;
  let say: (message: Typed) => void = () => undefined;
  const port: FramePort = { post: () => {}, hit: () => Promise.resolve([]), looks: () => Promise.resolve([]), page: () => Promise.resolve(null),
    still: () => Promise.resolve(null), focus: () => undefined, typing: (l) => { say = l; return () => undefined; }, drawn: () => null };
  store.getState().registerFrame(screen, port);
  store.getState().setEditingText({ screen, node: line });
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(createElement(DesignSessionContext.Provider, { value: store }, createElement(TextEditor))));
  return { say: (m: Typed) => say(m), leave: () => act(async () => store.getState().setEditingText(null)) };
}
async function scene(what: "line" | "page" | "page-again", paused = false) {
  const mates = designMates({ [HOME]: page("Home"), [B]: page("Come", "Other") }, ["juno", "mira"], { later: (then: () => void) => void Promise.resolve().then(then), lateMs: () => 1, twice: () => false });
  const ana = canvas(mates.get("juno")!, "Ana"), ben = canvas(mates.get("mira")!, "Ben");
  const { say, leave } = await fieldOn(ana, B);
  say({ kind: "typed", laid: 0, html: "Come", seq: 1, caret: 4 });
  if (paused) {
    say({ kind: "typed", laid: 0, html: "Come over", seq: 2, caret: 9 });
    await act(async () => { await new Promise((r) => setTimeout(r, 1100)); await turns(); });
  }
  say({ kind: "typed", laid: 0, html: "Come over at seven, bring a coat", seq: 3, caret: 20 });
  const said: string[] = [];
  ana.subscribe((s) => { const n = s.notice?.text; if (n && said.at(-1) !== n) said.push(n); });
  await act(async () => {
    if (what === "line") ben.getState().changeDesign({ screen: { file: B, edits: [{ kind: "remove", nodes: [[...readScreen(ben.getState().files.get(B)!.text).nodes.values()].find((o) => o.text?.startsWith("Come"))!.id] }] } });
    else ben.getState().removeFiles([B]);
    await turns();
    if (what === "page-again") { ben.getState().createFile(B, page("Ben's new page")); await turns(); }
  });
  await leave();
  await act(turns);
  const offers = ana.getState().offers;
  const seen = { said, page: ana.getState().files.get(B)?.text ?? null, offers: offers.map((o) => o.line), taken: ana.getState().taken.map((t) => [t.file, t.mine.replaceAll("\n", "")]), undo: ana.getState().undo.map((u) => u.by) };
  for (const o of offers) ana.getState().answerOffer(o.id, true);
  await act(turns);
  const words = [...ana.getState().files].flatMap(([file, t]) => (t.text.includes("bring a coat") ? [file] : []));
  return { ...seen, back: words, bens: ben.getState().files.get(B)?.text.includes("Ben's new page") ?? null };
}
it("control: line deleted before the first pause", async () => { const s = await scene("line"); expect(s.back, JSON.stringify(s)).toEqual([B]); });
it("page deleted before the first pause", async () => { const s = await scene("page"); expect(s.back.length, JSON.stringify(s)).toBe(1); });
it("page deleted and its name taken by a new page", async () => { const s = await scene("page-again"); expect([s.back.length, s.back.includes(B), s.bens], JSON.stringify(s)).toEqual([1, false, true]); });
it("page deleted after one pause, more typed since", async () => { const s = await scene("page", true); expect(s.back.length, JSON.stringify(s)).toBe(1); });
