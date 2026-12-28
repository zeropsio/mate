// @vitest-environment happy-dom
import { act, createElement, Fragment, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vite-plus/test";
import { designMates, type DesignMate } from "@t3tools/client-runtime/data/fixtures";
import { readManifest } from "@t3tools/shared/design/format";
import { readScreen } from "@t3tools/shared/design/tree";
import { createDesignSession, type DesignSessionStore } from "../designSession";
import type { DesignSource } from "../source";
import { stepLook } from "../history/historyRows";

const seen: { notes: (string | undefined)[]; onLook: ((s: unknown) => void) | null; bring: (() => Promise<string | null>) | null } = { notes: [], onLook: null, bring: null };
let session: DesignSessionStore;
vi.mock("./DrawnDesign", () => ({ DrawnDesign: (props: any) => {
  useEffect(() => { props.onSession?.(session); if (props.onSession !== undefined) session.getState().sync(props.source); });
  useEffect(() => { props.onStands?.(); });
  if (props.onSession === undefined) seen.notes = readManifest(props.source.files.get("design.json")?.text ?? null).notes.map((n) => n.text);
  return createElement(Fragment, null, props.past);
} }));
vi.mock("../history/HistoryCard", () => ({ HistoryCard: (p: any) => { seen.onLook = p.onLook; return null; }, HistoryStands: (p: any) => p.children, historyStanding: () => null }));
vi.mock("./DesignPast", () => ({ PastLine: (p: any) => { seen.bring = p.onBringBack ?? null; return null; }, pastShortWords: () => "", pastWords: () => "" }));
vi.mock("../people/RoomMarks", () => ({ lookingAt: () => null }));
const { DesignInTime } = await import("./DesignInTime");

const HOME = "home.html", LIST = "design.json";
const turns = async () => { for (let t = 0; t < 80; t += 1) await Promise.resolve(); };
const sourceOf = (mate: DesignMate): DesignSource => ({ path: "app/design/shop", state: "live", files: mate.files(), assets: new Map(), mayEdit: true, hands: [],
  order: { seat: mate.seat, clock: mate.clock() }, write: mate.write, putAsset: () => Promise.reject(new Error("no")) });
const canvas = (mate: DesignMate) => { const s = createDesignSession(sourceOf(mate)); s.getState().sync(sourceOf(mate)); mate.listen(() => s.getState().sync(sourceOf(mate))); return s; };
const h1 = (s: DesignSessionStore) => [...readScreen(s.getState().files.get(HOME)!.text).nodes.values()].find((n) => n.tag === "h1")!.id;
const notesAt = (mate: DesignMate) => readManifest(mate.files().get(LIST)?.text ?? null).notes.map((n) => n.text);
const note = (text: string, by: string) => ({ id: "note-" + by, text, by, at: "2026-12-28T10:00:00.000Z", screen: HOME, x: 1, y: 1, done: false, color: null, picture: null, replies: [] });

async function scene(whose: "mine" | "bens") {
  const mates = designMates({ [HOME]: `<title>Home</title>\n<body>\n  <h1 class="text-xl">Hello</h1>\n</body>\n`, [LIST]: `{\n  "name": "Shop"\n}\n` }, ["juno", "mira"], { later: (then: () => void) => void Promise.resolve().then(then), lateMs: () => 1, twice: () => false });
  const [juno, mira] = [mates.get("juno")!, mates.get("mira")!];
  session = canvas(juno); const ben = canvas(mira);
  session.getState().edit(HOME, { kind: "style", nodes: [h1(session)], set: { color: "#e11d48" } }); await turns();
  const colour = session.getState().undo.at(-1)!.id;
  session.getState().edit(HOME, { kind: "words", node: h1(session), runs: ["Welcome"] }); await turns();
  (whose === "mine" ? session : ben).getState().changeManifest((m) => ({ ...m, notes: [...m.notes, note("Is this the right red?", whose)] as never })); await turns();
  const before = [notesAt(juno), notesAt(mira)];
  const root = createRoot(document.createElement("div"));
  const render = () => root.render(createElement(DesignInTime as any, { source: sourceOf(juno), now: 0, asked: null, onShown: () => {}, onBack: () => {}, onPoint: () => {}, held: session, history: { mate: "Juno" }, onBringBack: async () => null, readPast: () => Promise.reject(new Error("no")) }));
  await act(async () => { render(); await turns(); });
  await act(async () => { seen.onLook!({ id: stepLook(colour), at: "2026-12-28T10:00:00.000Z" }); await turns(); });
  const preview = [...seen.notes];
  let answer: string | null = "none";
  await act(async () => { answer = await seen.bring!(); await turns(); });
  await act(async () => { render(); await turns(); });
  const text = juno.files().get(HOME)!.text;
  const after = [notesAt(juno), notesAt(mira)];
  const notice = session.getState().notice?.text ?? null;
  await act(async () => { session.getState().undoChange(); await turns(); });
  return { before, preview, answer, after, notice, broughtBack: text.includes("Hello") && text.includes("e11d48"), undone: [notesAt(juno), notesAt(mira)] };
}
it("my note", async () => { const s = await scene("mine"); expect(s.broughtBack, JSON.stringify(s)).toBe(true); expect(s.after, JSON.stringify(s)).toEqual(s.before); });
it("Ben's note", async () => { const s = await scene("bens"); expect(s.broughtBack, JSON.stringify(s)).toBe(true); expect(s.after, JSON.stringify(s)).toEqual(s.before); });
