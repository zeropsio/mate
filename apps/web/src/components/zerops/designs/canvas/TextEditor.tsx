/**
 * Words typed in place: the element itself is written in, in its frame (`text-edit`), so its
 * words keep their face, size, breaks, colours and width to the pixel and the caret is the
 * browser's own. The frame says back what the element holds (`typed`); Enter, Escape and leaving
 * all keep the words (⇧Enter breaks the line); ⌘Z takes them back. Inline elements (a link, an
 * emphasis) stay in the file as written. Words that are one of a component's fields set that
 * field's default (`componentField.ts`).
 */
import { memo, useEffect, useRef, useState, type PointerEvent } from "react";

import { applyEdit } from "@t3tools/shared/design/edit";
import { THEME_FILE } from "@t3tools/shared/design/format";
import { joinFile } from "@t3tools/shared/design/join";
import type { Box, NodeId, ScreenEdit, WordRun } from "@t3tools/shared/design/model";
import { followNodes, readScreen } from "@t3tools/shared/design/tree";

import {
  useDesignSession,
  useDesignSessionStore,
  useScreenBox,
  type DesignSessionStore,
  type EditingText,
} from "../designSession";
import { changedBy } from "../people/whoWrote";
import { focusCanvas, stageOf } from "./canvasFocus";
import { componentFieldOf } from "./componentField";
import { toWorld } from "./geometry";
import { twinsOf } from "./twins";
import { innerElement, writeInnerWords } from "./instanceSets";

export const TextEditor = memo(function TextEditor() {
  const editing = useDesignSession((s) => s.editingText);
  return editing && <Field editing={editing} key={editing.id} />;
});

/** What the editor holds, as a `words` edit takes it: elements that stood keep their node. */
function runsOf(element: Node): WordRun[] {
  const runs: WordRun[] = [];
  const push = (run: WordRun) => {
    const last = runs.at(-1);
    if (typeof run === "string" && typeof last === "string") runs[runs.length - 1] = last + run;
    else runs.push(run);
  };
  for (const child of Array.from(element.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      if (child.nodeValue) push(child.nodeValue);
    } else if (child instanceof HTMLElement) {
      const node = child.getAttribute("data-node");
      if (child.tagName === "BR") push(node ? { node, runs: [] } : { break: true });
      else if (node && child.hasAttribute("data-kept")) push({ node, runs: [], kept: true });
      else if (node) push({ node, runs: runsOf(child) });
      // An element the browser made while typing stands for its words alone.
      else for (const run of runsOf(child)) push(run);
    }
  }
  return runs;
}

/** The words as typed, whatever case the element's look sets them in. */
const typedOf = (element: Node): string =>
  Array.from(element.childNodes)
    .map((child) => (child.nodeName === "BR" ? "\n" : (child.nodeValue ?? typedOf(child))))
    .join("")
    .replace(/\n$/u, "");

/** A line's worth of the words, for a sentence about them. */
const quoted = (words: string) => {
  const line = words.replace(/\s+/gu, " ").trim();
  return `“${line.length > 60 ? `${line.slice(0, 59).trimEnd()}…` : line}”`;
};

/** The words in the field as they were laid or last saved: a change of theirs is made from here. */
interface Laid {
  readonly words: string;
  /** The screen's text then, and the element in it. */
  readonly text: string;
  readonly node: NodeId;
  /** An inline element of the field as `text` names it; undefined: not in it any more. */
  readonly named: (node: NodeId) => NodeId | undefined;
  /** The component's field the words are the default of. */
  readonly field: { readonly template: NodeId; readonly name: string } | null;
}

const runsNamed = (runs: ReadonlyArray<WordRun>, named: Laid["named"]): ReadonlyArray<WordRun> =>
  runs.flatMap((run): ReadonlyArray<WordRun> => {
    if (typeof run === "string" || "break" in run) return [run];
    const node = named(run.node);
    const inside = runsNamed(run.runs, named);
    return node === undefined
      ? inside
      : [{ node, runs: inside, ...(run.kept === true ? { kept: true as const } : {}) }];
  });

/** What the field holds, as a change of the text it was laid from. */
const changeOf = ({ node, named, field }: Laid, element: HTMLElement): ScreenEdit =>
  field === null
    ? { kind: "words", node, runs: runsNamed(runsOf(element), named) }
    : {
        kind: "attribute",
        nodes: [field.template],
        name: field.name,
        value: typedOf(element),
      };

/**
 * Writes the words typed as a change of the text they were laid from, with what somebody else
 * changed meanwhile joined to it as two saves are: the same words changed by both stand as theirs,
 * a line taken away stays away. Then the person's own are not written; `done`, they are offered
 * back, and they are never written on another element. Answers whether the screen has them now.
 */
function keepWords(
  store: DesignSessionStore,
  { id: typing, screen, gone }: EditingText,
  laid: Laid,
  element: HTMLElement,
  done: boolean,
): boolean {
  // The person's own step took it away: what they typed goes with it.
  if (gone === "mine") return false;
  const session = store.getState();
  if (typedOf(element) === laid.words) return false;
  const change = changeOf(laid, element);
  const now = session.files.get(screen)?.text;
  if (now === laid.text)
    return session.changeDesign({ screen: { file: screen, edits: [change] }, typing }) !== null;
  const theme = session.files.get(THEME_FILE)?.text ?? null;
  const mine = applyEdit(laid.text, change, theme)?.text;
  if (mine === undefined) return false;
  const who = changedBy(session, screen) ?? "Someone";
  const words = quoted(typedOf(element));
  const away = now === undefined || gone !== undefined;
  const both = away ? null : joinFile(screen, laid.text, mine, now);
  if (both !== null && both.met.length === 0) {
    session.changeDesign({
      files: [
        {
          file: screen,
          apply: (text) =>
            text === null ? undefined : joinFile(screen, laid.text, mine, text)?.text,
          refused: `This page was drawn anew while you wrote. Your words were: ${words}`,
        },
      ],
      typing,
    });
    return true;
  }
  if (!done) return false;
  const own = away ? mine : joinFile(screen, laid.text, now, mine)?.text;
  if (own === undefined) {
    session.say(`This page was drawn anew while you wrote. Your words were: ${words}`);
    return false;
  }
  session.offerBack({
    who,
    what: words,
    line: away
      ? `${who} deleted the line you wrote in: ${words}`
      : `${who} changed the same words, and theirs stand. You wrote: ${words}`,
    change: { file: screen, theirs: both?.text ?? laid.text, mine: own },
  });
  return false;
}

/** Without a key for this long the words typed so far are saved, the field still open. */
const PAUSE_MS = 900;

/**
 * What the frame says the element written in holds, as a detached element of tags and words (the
 * page's markup is parsed inert and never shown), its inline elements named as `names` says.
 */
function holdingOf(html: string, names: ReadonlyMap<NodeId, NodeId> | null): HTMLElement {
  const element = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html").body
    .firstElementChild as HTMLElement;
  if (names === null) return element;
  for (const named of Array.from(element.querySelectorAll("[data-node]"))) {
    const now = names.get(named.getAttribute("data-node")!);
    if (now === undefined) named.removeAttribute("data-node");
    else named.setAttribute("data-node", now);
  }
  return element;
}

/**
 * One element written in, in its frame. Over it stands only its outline, which takes the
 * presses on the words (the frame takes none): the caret goes where they point. Deleted under the
 * person's hands, what they wrote is kept as they leave.
 */
function Field({ editing }: { readonly editing: EditingText }) {
  const { screen, node, gone } = editing;
  const store = useDesignSessionStore();
  const placeNow = useScreenBox(screen);
  const measured = useDesignSession((s) => s.boxes.get(screen)?.[node] ?? null);
  // Once it stood it keeps standing where it last did: a place missing for a moment never moves
  // the outline, and a deleted element has none any more.
  const [stood, setStood] = useState<{ readonly place: Box; readonly box: Box } | null>(null);
  if (!gone && placeNow && measured && (stood?.place !== placeNow || stood.box !== measured))
    setStood({ place: placeNow, box: measured });
  const settled = useRef(false);
  const laid = useRef<Laid | null>(null);
  // What the element holds, as the frame last said it.
  const holding = useRef<HTMLElement | null>(null);
  const pause = useRef<ReturnType<typeof setTimeout>>(undefined);

  /** Saves what was typed so far and types on: what follows is a change of what was saved. */
  const saveSoFar = () => {
    const element = holding.current;
    const was = laid.current;
    // An instance's words are saved as the element is left: its set may be no element yet.
    if (settled.current || !element || !was || node.includes("/")) return;
    if (!keepWords(store, editing, was, element, false)) return;
    const session = store.getState();
    const text = session.files.get(screen)?.text;
    const typing = session.editingText;
    if (text === undefined || typing?.id !== editing.id || typing.gone) return;
    const inside = [...element.querySelectorAll("[data-node]")].flatMap((each) => {
      const name = was.named(each.getAttribute("data-node")!);
      return name === undefined ? [] : [name];
    });
    const followed = followNodes(readScreen(was.text), readScreen(text), inside);
    laid.current = {
      ...was,
      words: typedOf(element),
      text,
      node: typing.node,
      named: (inline) => followed.get(was.named(inline) ?? ""),
    };
  };

  /** Keeps what was typed; unchanged words come back as the same text: no write, no undo step. */
  const finish = () => {
    if (settled.current) return;
    settled.current = true;
    clearTimeout(pause.current);
    const session = store.getState();
    const element = holding.current;
    if (element && laid.current) {
      const inner = gone ? null : innerElement(session, screen, node);
      const same = typedOf(element) === laid.current.words;
      if (inner !== null) {
        if (!same) writeInnerWords(store, screen, inner, typedOf(element), runsOf(element));
      } else if (!node.includes("/")) keepWords(store, editing, laid.current, element, true);
      else if (!same)
        session.say(`What you wrote in was deleted. Your words were: ${quoted(typedOf(element))}`);
    }
    // Left, the element is drawn as the page has it, the words kept in it.
    session.frame(screen)?.post({ kind: "text-edit", node: null });
    if (session.editingText?.id === editing.id) session.setEditingText(null);
  };

  const keeping = useRef({ saveSoFar, finish });
  useEffect(() => {
    keeping.current = { saveSoFar, finish };
  });

  // The element is written in where it stands; what it holds comes back at every change.
  const [first] = useState(node);
  useEffect(() => {
    const session = store.getState();
    const port = session.frame(screen);
    if (!port) return;
    // Names its inline elements had in the page the writing began on, as today's text names them.
    let names: ReadonlyMap<NodeId, NodeId> | null = null;
    const stop = port.typing((message) => {
      if (message.kind === "key") {
        // A key of the canvas's (its zoom) does there what it does.
        stageOf(store)?.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: message.key,
            code: message.code,
            shiftKey: message.shift,
            altKey: message.alt,
            metaKey: message.meta,
            ctrlKey: message.ctrl,
            bubbles: true,
            cancelable: true,
          }),
        );
        return;
      }
      if (settled.current) return;
      if (names === null && !first.includes("/")) {
        const parsed = holdingOf(message.html, null);
        names = port.namesNow(
          message.laid,
          [...parsed.querySelectorAll("[data-node]")].map((each) =>
            each.getAttribute("data-node")!,
          ),
        );
      }
      const element = holdingOf(message.html, names);
      holding.current = element;
      if (laid.current === null) {
        const now = store.getState();
        const text = now.files.get(screen)?.text;
        const tree = now.tree(screen);
        if (text === undefined || !tree) return;
        const named = innerElement(now, screen, first) ? null : componentFieldOf(text, tree, first);
        laid.current = {
          words: typedOf(element),
          text,
          node: first,
          named: (inline) => inline,
          field: named && { template: named.template, name: named.name },
        };
      }
      if (message.done !== undefined) {
        keeping.current.finish();
        // Left by a key, the canvas has the keys again: the next ⌘Z is its own.
        if (message.done === "key") focusCanvas(store);
        return;
      }
      clearTimeout(pause.current);
      pause.current = setTimeout(() => keeping.current.saveSoFar(), PAUSE_MS);
    });
    // The cursor stands where the person pressed for it; opened another way, every word is chosen.
    const at = editing.at ? screenPointOf(store, screen, editing.at) : null;
    const text = session.files.get(screen)?.text;
    const tree = session.tree(screen);
    const twins =
      text === undefined || !tree || first.includes("/") ? [] : twinsOf(text, tree, first).twins;
    port.post({
      kind: "text-edit",
      node: first,
      ...(at === null ? {} : { at }),
      ...(twins.length === 0 ? {} : { twins }),
    });
    port.focus();
    return () => {
      stop();
      // Taken away while written in (a press elsewhere, the design closed): what was typed is kept.
      if (laid.current !== null) keeping.current.finish();
      else if (!settled.current) port.post({ kind: "text-edit", node: null });
    };
  }, [screen, first, store]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (gone === undefined) return;
    const session = store.getState();
    // Taken away by the person's own step (an undo): the words go with it, and nothing is said.
    if (gone === "mine") {
      session.setEditingText(null);
      return;
    }
    const who = changedBy(session, screen) ?? "Someone";
    session.say(`${who} deleted this line. What you write is kept.`);
  }, [gone, screen, store]);

  // The page going away keeps the words as leaving does.
  useEffect(() => {
    const leave = () => keeping.current.finish();
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      clearTimeout(pause.current);
    };
  }, []);

  if (!stood) return null;
  const { place, box } = stood;
  /** A press on the words, or its drag: the caret goes there in the frame, the keys stay there. */
  const point = (phase: "down" | "move", event: PointerEvent<HTMLDivElement>) => {
    const at = screenPointOf(store, screen, { x: event.clientX, y: event.clientY });
    const port = store.getState().frame(screen);
    if (at === null || !port) return;
    if (phase === "down") port.focus();
    port.post({
      kind: "text-point",
      phase,
      x: at.x,
      y: at.y,
      count: event.detail,
      shift: event.shiftKey,
    });
  };
  return (
    <div
      className="absolute top-0 left-0 origin-top-left cursor-text ring-1 ring-info"
      data-canvas-chrome="design"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        // The frame keeps the keys: a press here moves its caret, never the focus.
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        point("down", event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) point("move", event);
      }}
      onMouseDown={(event) => event.preventDefault()}
      style={{
        transform: `translate(calc(var(--vx) * 1px + ${place.x + box.x}px * var(--vz)), calc(var(--vy) * 1px + ${place.y + box.y}px * var(--vz))) scale(var(--vz))`,
        width: box.width,
        height: box.height,
      }}
    />
  );
}

/** A point of the app's window as the screen's own pixels; null where the screen has no place. */
function screenPointOf(
  store: DesignSessionStore,
  screen: string,
  client: { readonly x: number; readonly y: number },
): { readonly x: number; readonly y: number } | null {
  const stage = stageOf(store);
  const session = store.getState();
  const place = session.places.get(screen);
  if (!stage || !place) return null;
  const rect = stage.getBoundingClientRect();
  const world = toWorld(session.view, { x: client.x - rect.left, y: client.y - rect.top });
  return { x: world.x - place.x, y: world.y - place.y };
}
