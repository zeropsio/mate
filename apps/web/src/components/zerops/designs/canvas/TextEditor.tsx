/**
 * Words typed in place: the element itself is written in, in its frame (`text-edit`), so its
 * words keep their face, size, breaks, colours and width to the pixel and the caret is the
 * browser's own. The frame says back what the element holds (`typed`); Enter, Escape and leaving
 * all keep the words (⇧Enter breaks the line); ⌘Z takes them back. Inline elements (a link, an
 * emphasis) stay in the file as written. ⌘B, ⌘I, ⌘U and the panel's colour, weight and size put
 * their look on what is chosen (`markWords`), at a caret on what is typed next, all chosen on the
 * text itself: each a step of its own after the typing before it, one undo. Words that are one of a component's fields set that
 * field's default (`componentField.ts`). Somebody else's change of the words under the field is
 * taken into it as it comes (`layWords`), the caret at the letter it stood at; the element
 * deleted under it, the field stands until it is left.
 */
import { idIn } from "../frame/frameNames";
import { memo, useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";

import { applyEdit, runsOf as wordsInText } from "@t3tools/shared/design/edit";
import { THEME_FILE } from "@t3tools/shared/design/format";
import { joinFile } from "@t3tools/shared/design/join";
import type {
  Box,
  DesignText,
  NodeId,
  ScreenEdit,
  ScreenTree,
  WordRun,
} from "@t3tools/shared/design/model";
import { textWhenEmpty } from "@t3tools/shared/design/naming";
import { followNodes, readScreen } from "@t3tools/shared/design/tree";
import { designFileKind } from "@t3tools/shared/design/format";
import {
  linkAround,
  looksIn,
  markWords,
  ownLookOf,
  type MarkedProperty,
  type WordMark,
} from "@t3tools/shared/design/wordMarks";
import { changesWithin, layWords, ownRanges } from "@t3tools/shared/design/words";

import {
  useDesignSession,
  useDesignSessionStore,
  useScreenBox,
  type DesignSessionStore,
  type EditingText,
} from "../designSession";
import { changedBy } from "../people/whoWrote";
import { designOf, focusCanvas, keyFromWords, stageOf } from "./canvasFocus";
import { pressAt, textEnds, type TextAct } from "./textEnds";
import { componentFieldOf } from "./componentField";
import { namesInField } from "./fieldNames";
import { fieldHolds, fieldWordsStand } from "./fieldWords";
import { loosePageOf } from "./loosePages";
import { toWorld } from "./geometry";
import { leftEmpty, NEW_TEXT } from "./newText";
import { twinsOf } from "./twins";
import { innerElement, writeInnerWords } from "./instanceSets";
import { LinkCard } from "./LinkCard";

/** The text's own look where its words say nothing else, as the panel or the frame reads it. */
type OwnLook = Readonly<Partial<Record<MarkedProperty, string>>>;

/**
 * What she chose in the open field, for the panel: the looks of the words chosen (`looksIn`), and
 * whether it is part of them (a look then goes on those words alone).
 */
export interface FieldChoice {
  readonly screen: string;
  readonly node: NodeId;
  readonly looks: ReadonlyArray<Partial<Record<MarkedProperty, string>>>;
  /** Part of its words chosen, or only a caret: a look of the panel goes there, never on all. */
  readonly part: boolean;
}
interface FieldHands {
  choice: FieldChoice | null;
  readonly listeners: Set<() => void>;
  press: ((mark: WordMark, base: OwnLook) => void) | null;
  /** Ends the open text now, what she typed kept: something else begins (`beginElse`). */
  end: (() => void) | null;
}
const FIELDS = new WeakMap<DesignSessionStore, FieldHands>();
const handsOf = (store: DesignSessionStore): FieldHands => {
  let hands = FIELDS.get(store);
  if (hands === undefined) {
    hands = { choice: null, listeners: new Set(), press: null, end: null };
    FIELDS.set(store, hands);
  }
  return hands;
};
const NO_STORE: FieldHands = { choice: null, listeners: new Set(), press: null, end: null };

/** What she chose in the open field, as it changes; null with no field open. */
export function useFieldChoice(store: DesignSessionStore | null): FieldChoice | null {
  const hands = store === null ? NO_STORE : handsOf(store);
  return useSyncExternalStore(
    (listener) => {
      hands.listeners.add(listener);
      return () => hands.listeners.delete(listener);
    },
    () => hands.choice,
  );
}

/** A look of the panel put on what she chose in the open field (or on what she types next there). */
export function lookOnChoice(store: DesignSessionStore, mark: WordMark, base: OwnLook): boolean {
  const press = handsOf(store).press;
  if (press === null) return false;
  press(mark, base);
  return true;
}

/**
 * Something else begun in the design (a tool, Undo pressed, another page of the column, the panel
 * closed): an open text ends first, what she typed kept, before that act does anything.
 */
export function beginElse(
  store: DesignSessionStore,
  what: Extract<TextAct, { kind: "begin" }>["what"],
) {
  if (textEnds({ kind: "begin", what })) handsOf(store).end?.();
}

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
      // A line break is a break, the page's or one she typed: the words' runs name no element
      // of it (`runsOf` in edit.ts), so a fold places it, and names it by what holds it.
      if (child.tagName === "BR") push({ break: true });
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
  /** The make of the page as the words were laid on it: another make under its name is it gone. */
  readonly made: DesignText["made"];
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

/** What a reader reads of words: their letters, a line break as one. */
const lettersOf = (runs: ReadonlyArray<WordRun>): string =>
  runs
    .map((run) => (typeof run === "string" ? run : "break" in run ? "\n" : lettersOf(run.runs)))
    .join("");
const escaped = (words: string) =>
  words.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;");
/** An element's start tag as the page writes it, from its tag and attributes. */
const startTagOf = (tag: string, attributes: ReadonlyMap<string, string>) =>
  `<${tag}${[...attributes]
    .map(([name, value]) => ` ${name}="${escaped(value).replace(/"/gu, "&quot;")}"`)
    .join("")}>`;

/**
 * Words without the elements she emptied: one that held words when the field was laid and holds
 * none now (her bold word deleted, the browser leaving its element) goes with them. One that held
 * none (an icon drawn by its class) stays.
 */
const withoutEmptied = (
  runs: ReadonlyArray<WordRun>,
  heldWords: ReadonlySet<NodeId>,
): ReadonlyArray<WordRun> =>
  runs.flatMap((run): ReadonlyArray<WordRun> => {
    if (typeof run === "string" || "break" in run) return [run];
    const inner = withoutEmptied(run.runs, heldWords);
    if (inner.length === 0 && run.kept !== true && heldWords.has(run.node)) return [];
    return [{ ...run, runs: inner }];
  });

/** The elements of a line that hold words, by their names in its text. */
const holdingWords = (runs: ReadonlyArray<WordRun>): ReadonlyArray<NodeId> =>
  runs.flatMap((run) =>
    typeof run === "string" || "break" in run
      ? []
      : [...(lettersOf(run.runs) === "" ? [] : [run.node]), ...holdingWords(run.runs)],
  );

/** What the field holds, as a change of the text it was laid from. */
const changeOf = ({ node, named, field, text }: Laid, element: HTMLElement): ScreenEdit =>
  field === null
    ? {
        kind: "words",
        node,
        runs: withoutEmptied(
          runsNamed(runsOf(element), named),
          new Set(holdingWords(wordsInText(text, readScreen(text), node))),
        ),
      }
    : {
        kind: "attribute",
        nodes: [field.template],
        name: field.name,
        value: typedOf(element),
      };

const namesIn = (runs: ReadonlyArray<WordRun>): ReadonlyArray<NodeId> =>
  runs.flatMap((run) =>
    typeof run === "string" || "break" in run ? [] : [run.node, ...namesIn(run.runs)],
  );
const renamed = (
  runs: ReadonlyArray<WordRun>,
  name: (node: NodeId) => NodeId | undefined,
): ReadonlyArray<WordRun> =>
  runs.flatMap((run): ReadonlyArray<WordRun> => {
    if (typeof run === "string" || "break" in run) return [run];
    const node = name(run.node);
    const inside = renamed(run.runs, name);
    return node === undefined ? inside : [{ ...run, node, runs: inside }];
  });
/**
 * The page's words now under a field, taken into what it holds (`layWords`: the page's change and
 * the person's typing both stand, the caret at its letter). `laid` is the field laid from the page
 * as it is now; `runs` the words as the page names them now; `theirs` whether the page's change
 * changed words this field had typed since it opened (`typed`: its own ranges).
 */
function layIn(
  was: Laid,
  element: HTMLElement,
  text: string,
  tree: ScreenTree,
  node: NodeId,
  caret: number | null,
  /** The other end of what she chose, where it is not the caret: carried through as the caret is. */
  anchor: number | null = null,
): {
  readonly laid: Laid;
  readonly runs: ReadonlyArray<WordRun>;
  /** The field's inline elements and things by their names in the field. */
  readonly fieldRuns: ReadonlyArray<WordRun>;
  /** The elements new to the field, by the names it gives them: their start tags. */
  readonly made: ReadonlyMap<NodeId, string>;
  readonly caret: number | null;
  readonly anchor: number | null;
  readonly page: ReadonlyArray<WordRun>;
  readonly before: ReadonlyArray<WordRun>;
  /** What the field held, as the page names its elements now. */
  readonly mine: ReadonlyArray<WordRun>;
} | null {
  const wasTree = readScreen(was.text);
  if (!wasTree.nodes.has(was.node) || !tree.nodes.has(node)) return null;
  const before = wordsInText(was.text, wasTree, was.node);
  const field = [...element.querySelectorAll("[data-node]")].map((each) =>
    each.getAttribute("data-node")!,
  );
  const wasOf = new Map(
    field.flatMap((name) => {
      const at = was.named(name);
      return at === undefined ? [] : [[at, name] as const];
    }),
  );
  const mine = runsNamed(runsOf(element), was.named);
  const follow = followNodes(wasTree, tree, [...new Set([...namesIn(before), ...namesIn(mine)])]);
  const back = new Map([...follow].map(([from, to]) => [to, from] as const));
  const page = wordsInText(text, tree, node);
  // New to the line since: named apart, so no name of the text it was laid from is taken.
  const theirs = renamed(page, (one) => back.get(one) ?? `+${one}`);
  const laid = layWords(before, mine, theirs, caret);
  const now = (one: NodeId) => (one.startsWith("+") ? one.slice(1) : follow.get(one));
  // An element new to the line (a look somebody put on part of it, hers too) comes into the field
  // as the page writes it, by a name of the field's own: her next save names it, never drops it.
  const adopted = new Map<NodeId, NodeId>();
  const made = new Map<NodeId, string>();
  // Named apart from every name the field holds: a page's names are places, and a place's name
  // passes to what stands there next (a look put around the last one takes that one's name).
  const taken = new Set(field);
  let fresh = 0;
  const nameNew = () => {
    while (taken.has(`~${String(fresh)}`)) fresh += 1;
    taken.add(`~${String(fresh)}`);
    return `~${String(fresh)}`;
  };
  const adopt = (runs: ReadonlyArray<WordRun>): ReadonlyArray<WordRun> =>
    runs.flatMap((run): ReadonlyArray<WordRun> => {
      if (typeof run === "string" || "break" in run) return [run];
      const inside = adopt(run.runs);
      const name = wasOf.get(run.node);
      if (name !== undefined) return [{ ...run, node: name, runs: inside }];
      const one = run.node.startsWith("+") ? tree.nodes.get(run.node.slice(1)) : undefined;
      if (one === undefined || run.kept === true) return inside;
      const given = nameNew();
      adopted.set(given, one.id);
      made.set(given, startTagOf(one.tag, one.attributes));
      return [{ ...run, node: given, runs: inside }];
    });
  const fieldRuns = adopt(laid.runs);
  return {
    laid: {
      words: lettersOf(page),
      text,
      node,
      named: (name) => adopted.get(name) ?? follow.get(was.named(name) ?? ""),
      field: was.field,
      made: was.made,
    },
    runs: renamed(laid.runs, now),
    fieldRuns,
    made,
    caret: laid.caret,
    anchor:
      anchor === null || anchor === caret ? null : layWords(before, mine, theirs, anchor).caret,
    page,
    before,
    mine: renamed(mine, (one) => follow.get(one)),
  };
}

const TOGGLED = {
  bold: { property: "font-weight", on: "700", off: "400" },
  italic: { property: "font-style", on: "italic", off: "normal" },
  underline: { property: "text-decoration-line", on: "underline", off: "none" },
} as const;

/**
 * A key's look on all of a text's words: the text's own, as a press of the panel sets it. On where
 * a word lacks it, else off: the text's own taken away, or where it has it from around it, its own
 * opposite set. Null: nothing to change.
 */
function wholeLook(
  tree: ScreenTree,
  node: NodeId,
  runs: ReadonlyArray<WordRun>,
  toggle: keyof typeof TOGGLED,
  base: OwnLook,
  theme: string | null,
): ScreenEdit | null {
  const { property, on, off } = TOGGLED[toggle];
  const has = (value: string | undefined) =>
    property === "font-weight"
      ? Number.parseFloat(value ?? "400") >= 600
      : (value ?? "").split(/\s+/u).includes(on);
  const looks = looksIn({ tree, runs, from: 0, to: lettersOf(runs).length, theme });
  if (looks.length === 0) return null;
  const turnOn = looks.some((look) => !has(look[property] ?? base[property]));
  const own = ownLookOf(tree, node, theme)[property];
  const value = turnOn ? on : own !== undefined && has(own) ? null : off;
  return { kind: "style", nodes: [node], set: { [property]: value } };
}

/** The field's holding as the frame's `text-take` says it, its elements by the frame's names. */
const takeHtml = (
  runs: ReadonlyArray<WordRun>,
  frameName: (field: NodeId) => NodeId | undefined,
  made: ReadonlyMap<NodeId, string> = new Map(),
): string =>
  runs
    .map((run) => {
      if (typeof run === "string") return escaped(run);
      if ("break" in run) return "<br>";
      const start = made.get(run.node);
      if (start !== undefined) {
        const tag = /^<([a-z][a-z0-9-]*)/u.exec(start)?.[1] ?? "span";
        return `${start.slice(0, -1)} data-node="${escaped(run.node).replace(/"/gu, "&quot;")}" data-made>${takeHtml(run.runs, frameName, made)}</${tag}>`;
      }
      const name = frameName(run.node);
      const named =
        name === undefined ? "" : ` data-node="${escaped(name).replace(/"/gu, "&quot;")}"`;
      if (run.kept === true) return name === undefined ? "" : `<span${named} data-kept></span>`;
      return `<span${named}>${takeHtml(run.runs, frameName, made)}</span>`;
    })
    .join("");

/**
 * Writes the words typed as a change of the text they were laid from. Where somebody else changed
 * the page meanwhile, the typing is laid on the words as they are now (`layIn`); a component's
 * field is joined to it as two saves are, the same words changed by both standing as theirs. A
 * line taken away stays away: the person's own are not written; `done`, they are offered back, and
 * they are never written on another element. Answers whether the screen has them now.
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
  // Not into a line or a page somebody took away: a page held under the field still shows the
  // text it was laid on (`pageHeld`).
  if (now === laid.text && gone === undefined)
    return session.changeDesign({ screen: { file: screen, edits: [change] }, typing }) !== null;
  const away = now === undefined || gone !== undefined;
  // Somebody else's change of the page meanwhile and the person's typing both stand.
  const tree = session.tree(screen);
  const node = session.editingText?.id === typing ? session.editingText.node : null;
  const taken =
    away || laid.field !== null || !tree || node === null
      ? null
      : layIn(laid, element, now, tree, node, null);
  if (taken !== null)
    return (
      session.changeDesign({
        screen: { file: screen, edits: [{ kind: "words", node: node!, runs: taken.runs }] },
        typing,
      }) !== null
    );
  const theme = session.files.get(THEME_FILE)?.text ?? null;
  const mine = applyEdit(laid.text, change, theme)?.text;
  if (mine === undefined) return false;
  const who = changedBy(session, screen) ?? "Someone";
  const words = quoted(typedOf(element));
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
  // The page itself gone: theirs is no page at all, so a press brings hers back whole, beside
  // another page that took its name meanwhile.
  const pageGone =
    now === undefined ||
    session.pageHeld === screen ||
    (laid.made !== undefined && !session.sameMakeNow(screen, laid.made));
  session.offerBack({
    who,
    what: words,
    line: pageGone
      ? `${who} deleted the page you wrote in: ${words}`
      : away
        ? `${who} deleted the line you wrote in: ${words}`
        : `${who} changed the same words, and theirs stand. You wrote: ${words}`,
    change: { file: screen, theirs: pageGone ? "" : (both?.text ?? laid.text), mine: own },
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
  // What the element holds, as the frame last said it, and the how-many-th saying with its caret.
  const holding = useRef<HTMLElement | null>(null);
  const said = useRef<{
    readonly seq: number;
    readonly caret: number | null;
    readonly anchor?: number | null;
  }>({
    seq: 0,
    caret: null,
  });
  // Names of its inline elements as the frame's page names them -> as the field names them.
  const names = useRef<ReadonlyMap<NodeId, NodeId> | null>(null);
  // A change of the page sent to the frame to take in, and the field laid from it once taken.
  const pending = useRef<{ readonly seq: number; readonly laid: Laid } | null>(null);
  // Its words as it opened: what it typed since is the person's own.
  const opened = useRef<string | null>(null);
  // Whether anything was ever typed in it (`leftEmpty`): saved on the way, its words say it no more.
  const wrote = useRef(false);
  const pause = useRef<ReturnType<typeof setTimeout>>(undefined);
  // A save waiting for the answer to the last one, or for the page's change to be in the field.
  const saveAfter = useRef(false);
  const saving = useRef(false);
  // A look pressed while she writes, put on what she chose (`range`: on what she just typed) once
  // her typing is saved under it: the look is a step of its own, one undo.
  const asked = useRef<{
    readonly mark: WordMark;
    readonly base: OwnLook;
    readonly range?: readonly [number, number];
  } | null>(null);
  // A look pressed at a caret: put on what she types next there.
  const next = useRef<{
    readonly mark: WordMark;
    readonly base: OwnLook;
    readonly at: number;
    readonly words: string;
  } | null>(null);
  // Her last change here was a look: ⌘Z there takes it back as the canvas's undo.
  const pressed = useRef(false);
  // Her outline while a right press goes through it to the words: back at the frame's next word.
  const outline = useRef<HTMLElement | null>(null);
  // The card a link on the chosen words is written in (⌘K): their letters, box and link.
  const [linking, setLinking] = useState<{
    readonly range: readonly [number, number];
    readonly box: Box;
    readonly href: string | null;
  } | null>(null);

  /** The page's words under the field changed: taken into it, the caret where it stood. */
  const takeIn = () => {
    const was = laid.current;
    const element = holding.current;
    if (settled.current || pending.current || !was || !element || was.field !== null) return;
    if (node.includes("/")) return;
    const session = store.getState();
    const typing = session.editingText;
    if (typing?.id !== editing.id || typing.gone) return;
    const text = session.files.get(screen)?.text;
    const tree = session.tree(screen);
    const port = session.frame(screen);
    if (text === undefined || text === was.text || !tree || !port) return;
    // Its own words and their marks as the field was laid on them, or the very words the field
    // holds already (heard, shown before her step came): only the newer page is noted, so the next
    // save stands on it; the field, its caret, what she chose and composes stay as they are.
    const tagOf = (name: NodeId) =>
      element.querySelector(`[data-node="${CSS.escape(name)}"]`)?.tagName.toLowerCase() ?? "";
    const stand = fieldWordsStand(was.text, was.node, text, typing.node);
    if (stand || fieldHolds(runsOf(element), tagOf, text, typing.node)) {
      const inside = [...element.querySelectorAll("[data-node]")].flatMap((each) => {
        const name = was.named(each.getAttribute("data-node")!);
        return name === undefined ? [] : [name];
      });
      const followed = namesInField(was.text, text, typing.node, inside);
      laid.current = {
        ...was,
        ...(stand ? {} : { words: typedOf(element) }),
        text,
        node: typing.node,
        named: (inline) => followed.get(was.named(inline) ?? ""),
      };
      return;
    }
    const taken = layIn(
      was,
      element,
      text,
      tree,
      typing.node,
      said.current.caret,
      said.current.anchor ?? null,
    );
    // Her caret unknown (the frame has said none yet): laid once it says one.
    if (taken === null || taken.caret === null) return;
    const frameOf = new Map([...(names.current ?? [])].map(([frame, field]) => [field, frame]));
    pending.current = { seq: said.current.seq, laid: taken.laid };
    // What comes in new is named in the frame as in the field.
    if (taken.made.size > 0)
      names.current = new Map([
        ...(names.current ?? []),
        ...[...taken.made.keys()].map((name) => [name, name] as const),
      ]);
    port.post({
      kind: "text-take",
      html: takeHtml(taken.fieldRuns, (field) => frameOf.get(field), taken.made),
      ...(pressed.current ? { mark: true } : {}),
      caret: taken.caret,
      ...(taken.anchor === null ? {} : { anchor: taken.anchor }),
      seq: said.current.seq,
    });
    // Words this field typed, changed by somebody else meanwhile: theirs stand, the person's offered back.
    const before = lettersOf(taken.before);
    if (
      opened.current === null ||
      !changesWithin([before], [lettersOf(taken.page)], ownRanges([opened.current], [before]))
    )
      return;
    const own = applyEdit(
      text,
      { kind: "words", node: typing.node, runs: taken.mine },
      session.files.get(THEME_FILE)?.text ?? null,
    )?.text;
    if (own === undefined) return;
    const who = changedBy(session, screen) ?? "Someone";
    const words = quoted(typedOf(element));
    session.offerBack({
      who,
      what: words,
      line: `${who} changed the same words, and theirs stand. You wrote: ${words}`,
      change: { file: screen, theirs: text, mine: own },
    });
  };

  /** Saves what was typed so far and types on: what follows is a change of what was saved. */
  const saveSoFar = () => {
    const element = holding.current;
    const was = laid.current;
    // An instance's words are saved as the element is left: its set may be no element yet.
    if (settled.current || !element || !was || node.includes("/")) return;
    // While what it saved last is on its way, nothing more is made a step: the answer brings the
    // page with what others did meanwhile, it comes into the field, and then the words are saved,
    // stamped after it. So the page under the field is never held back for more than that.
    if (store.getState().writing) {
      saveAfter.current = true;
      return;
    }
    // The page changed under the field: taken in first, saved once the field holds it.
    if (was.field === null && store.getState().files.get(screen)?.text !== was.text) {
      saveAfter.current = true;
      takeIn();
      return;
    }
    saveAfter.current = false;
    saving.current = true;
    const kept = keepWords(store, editing, was, element, false);
    saving.current = false;
    if (!kept) return;
    const session = store.getState();
    const text = session.files.get(screen)?.text;
    const typing = session.editingText;
    if (text === undefined || typing?.id !== editing.id || typing.gone) return;
    const inside = [...element.querySelectorAll("[data-node]")].flatMap((each) => {
      const name = was.named(each.getAttribute("data-node")!);
      return name === undefined ? [] : [name];
    });
    const followed = namesInField(was.text, text, typing.node, inside);
    laid.current = {
      ...was,
      words: typedOf(element),
      text,
      node: typing.node,
      named: (inline) => followed.get(was.named(inline) ?? ""),
    };
  };

  /** Where she chose, in letters of the field: from, to. */
  const chosen = (): readonly [number, number] | null => {
    const { caret, anchor } = said.current;
    if (caret === null) return null;
    return anchor === null || anchor === undefined
      ? [caret, caret]
      : [Math.min(caret, anchor), Math.max(caret, anchor)];
  };

  /** A look pressed: on what she chose, at a caret on what she types next, all chosen the text's. */
  const press = (mark: WordMark, base: OwnLook) => {
    asked.current = { mark, base };
    putLook();
  };

  const putLook = () => {
    const ask = asked.current;
    const element = holding.current;
    if (ask === null || settled.current || !element || !laid.current || pending.current) return;
    if (laid.current.field !== null || node.includes("/")) {
      asked.current = null;
      return;
    }
    const inPage = () => {
      const was = laid.current;
      return (
        was !== null &&
        store.getState().files.get(screen)?.text === was.text &&
        typedOf(element) === was.words
      );
    };
    // Her typing goes first, as the step it is; the look waits until it stands under it.
    if (!inPage()) {
      saveSoFar();
      if (!inPage()) return;
    }
    asked.current = null;
    const range = ask.range ?? chosen();
    if (range === null) return;
    const [from, to] = range;
    if (from === to) {
      const again =
        next.current !== null && JSON.stringify(next.current.mark) === JSON.stringify(ask.mark);
      next.current = again ? null : { ...ask, at: from, words: typedOf(element) };
      return;
    }
    const session = store.getState();
    const was = laid.current!;
    const tree = readScreen(was.text);
    const theme = session.files.get(THEME_FILE)?.text ?? null;
    const runs = runsNamed(runsOf(element), was.named);
    const marked = markWords({ tree, runs, from, to, mark: ask.mark, base: ask.base, theme });
    const edit: ScreenEdit | null =
      marked !== null
        ? { kind: "words", node: was.node, runs: marked.runs, made: marked.made }
        : "toggle" in ask.mark
          ? wholeLook(tree, was.node, runs, ask.mark.toggle, ask.base, theme)
          : { kind: "style", nodes: [was.node], set: { [ask.mark.property]: ask.mark.value } };
    if (edit === null) return;
    pressed.current = true;
    session.changeDesign({ screen: { file: screen, edits: [edit] } });
  };

  /**
   * ⌘K: the card for a link on what she chose; at a caret in a link, on that link whole; at a
   * caret elsewhere, on all the words, as a look with nothing chosen goes.
   */
  const askLink = (box: Box) => {
    const element = holding.current;
    const was = laid.current;
    const range = chosen();
    if (!element || !was || !range || was.field !== null || node.includes("/")) return;
    const runs = runsNamed(runsOf(element), was.named);
    const tree = readScreen(was.text);
    const theme = store.getState().files.get(THEME_FILE)?.text ?? null;
    const around = range[0] === range[1] ? linkAround(tree, runs, range[0]) : null;
    const [from, to]: readonly [number, number] =
      around !== null
        ? [around.from, around.to]
        : range[0] === range[1]
          ? [0, lettersOf(runs).length]
          : range;
    const links = new Set(
      looksIn({ tree, runs, from, to, theme }).map((look) => look.link ?? null),
    );
    setLinking({ range: [from, to], box, href: links.size === 1 ? [...links][0]! : null });
  };

  /** What she chose, said to the panel as it changes. */
  const sayChoice = () => {
    const element = holding.current;
    const was = laid.current;
    const range = chosen();
    const hands = handsOf(store);
    let choice: FieldChoice | null = null;
    if (element && was && range && was.field === null && !node.includes("/")) {
      const runs = runsNamed(runsOf(element), was.named);
      const theme = store.getState().files.get(THEME_FILE)?.text ?? null;
      const total = lettersOf(runs).length;
      // At a caret, the look of the letter before it: what she types there takes it.
      const [from, to] =
        range[0] < range[1] ? range : [Math.max(0, range[0] - 1), Math.max(1, range[0])];
      choice = {
        screen,
        node: was.node,
        looks: looksIn({ tree: readScreen(was.text), runs, from, to, theme }),
        part: !(range[0] === 0 && range[1] >= total && total > 0),
      };
    }
    if (JSON.stringify(choice) === JSON.stringify(hands.choice)) return;
    hands.choice = choice;
    for (const listener of hands.listeners) listener();
  };

  /** Keeps what was typed; unchanged words come back as the same text: no write, no undo step. */
  const finish = () => {
    if (settled.current) return;
    settled.current = true;
    clearTimeout(pause.current);
    const session = store.getState();
    const element = holding.current;
    // A text the Text tool made for this field and left empty goes: joined to its making, nothing
    // of it stays, not even a step to take back. A text of its own left with no words goes too, as
    // Figma takes the layer away on leaving: in the step of its emptying, one undo brings it back
    // with its words; a box that held words stays a box.
    const typed = element ? typedOf(element) : null;
    const emptied =
      element !== null &&
      typed !== null &&
      typed.trim() === "" &&
      !node.includes("/") &&
      element.querySelector("img, svg, picture, video, [data-kept]") === null &&
      textWhenEmpty(session.tree(screen)?.nodes.get(node)?.tag ?? "");
    if (
      element &&
      !gone &&
      (emptied ||
        leftEmpty({ made: editing.made ? NEW_TEXT : undefined, wrote: wrote.current, typed }))
    ) {
      // A loose text goes with its page: no empty paper stays.
      const loose = loosePageOf(session, { screen, nodes: [node] });
      session.changeDesign(
        loose === null
          ? {
              screen: { file: screen, edits: [{ kind: "remove", nodes: [node] }] },
              typing: editing.id,
            }
          : {
              files: [
                {
                  file: loose,
                  apply: () => null,
                  refused: "The text was changed meanwhile, so it stayed.",
                },
              ],
              typing: editing.id,
            },
      );
    } else if (element && laid.current) {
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

  const keeping = useRef({ saveSoFar, finish, takeIn, press, putLook, sayChoice, askLink });
  useEffect(() => {
    keeping.current = { saveSoFar, finish, takeIn, press, putLook, sayChoice, askLink };
  });
  // The panel's looks go on what she chose here while the field is open.
  useEffect(() => {
    const hands = handsOf(store);
    hands.press = (mark, base) => keeping.current.press(mark, base);
    hands.end = () => keeping.current.finish();
    return () => {
      hands.press = null;
      hands.end = null;
      hands.choice = null;
      for (const listener of hands.listeners) listener();
    };
  }, [store]);

  // The element is written in where it stands; what it holds comes back at every change.
  const [first] = useState(node);
  /**
   * The design id of the element the field opened on: the frame opens the field only on the
   * element of that id, never on one that stands at its place in another page (`frame/protocol.ts`).
   */
  const [meant] = useState(() => {
    const file = store.getState().files.get(screen);
    return file === undefined ? undefined : idIn({ text: file.text, ids: file.ids }, node);
  });
  useEffect(() => {
    const session = store.getState();
    const port = session.frame(screen);
    if (!port) return;
    const stop = port.typing((message) => {
      // The words have said what the right press did: the canvas takes the presses back.
      if (outline.current !== null) {
        port.passPresses?.(false);
        outline.current.style.pointerEvents = "";
        outline.current = null;
      }
      if (message.kind === "link") {
        if (!settled.current) keeping.current.askLink(message.box);
        return;
      }
      if (message.kind === "mark") {
        if (!settled.current) keeping.current.press({ toggle: message.toggle }, message.base);
        return;
      }
      if (message.kind === "key") {
        // A key of the canvas's (its zoom) does there what it does.
        keyFromWords(stageOf(store), {
          key: message.key,
          code: message.code,
          shiftKey: message.shift,
          altKey: message.alt,
          metaKey: message.meta,
          ctrlKey: message.ctrl,
        });
        return;
      }
      if (settled.current) return;
      // The field's own elements, by the names they have in the page the writing began on.
      if (names.current === null && !first.includes("/")) {
        const parsed = holdingOf(message.html, null);
        names.current = new Map(
          [...parsed.querySelectorAll("[data-node]")].map((each) => {
            const name = each.getAttribute("data-node")!;
            return [name, name] as const;
          }),
        );
      }
      const element = holdingOf(message.html, names.current);
      holding.current = element;
      said.current = {
        seq: message.seq,
        caret: message.caret ?? null,
        anchor: message.anchor ?? null,
      };
      // The frame took the page's change in (or refused it: it is laid again from this holding).
      if (pending.current !== null) {
        if (message.took === true) laid.current = pending.current.laid;
        pending.current = null;
        if (saveAfter.current) queueMicrotask(() => keeping.current.saveSoFar());
      }
      // A look waits for her typing to stand under it, or for what she types next at its caret.
      queueMicrotask(() => keeping.current.putLook());
      const waiting = next.current;
      if (waiting !== null && message.took !== true) {
        const grew = typedOf(element).length - waiting.words.length;
        next.current = null;
        if (grew > 0 && message.caret === waiting.at + grew && message.anchor === undefined) {
          asked.current = {
            mark: waiting.mark,
            base: waiting.base,
            range: [waiting.at, waiting.at + grew],
          };
          queueMicrotask(() => keeping.current.putLook());
        }
      }
      if (message.took !== true && typedOf(element) !== laid.current?.words)
        pressed.current = false;
      queueMicrotask(() => keeping.current.sayChoice());
      if (laid.current === null) {
        const now = store.getState();
        const today = now.files.get(screen)?.text;
        if (today === undefined) return;
        const typing = now.editingText?.id === editing.id ? now.editingText.node : first;
        // Laid from the page the frame had drawn, which the words it says come from: on a newer one
        // the words another person just put into the line would read as taken out by this person.
        const drawn = port.drawn(message.laid, typing);
        const { text, node: at } = drawn ?? { text: today, node: typing };
        const named = innerElement(now, screen, first)
          ? null
          : componentFieldOf(text, readScreen(text), at);
        laid.current = {
          words: typedOf(element),
          text,
          node: at,
          named: (inline) => inline,
          field: named && { template: named.template, name: named.name },
          made: now.files.get(screen)?.made,
        };
        opened.current = typedOf(element);
      } else if (typedOf(element) !== opened.current) wrote.current = true;
      // Her words lost the keys (the panel, a list, another window): that ends nothing
      // (`textEnds`); what she typed is saved, a closed laptop costs no sentence.
      if (message.done === "left" && !textEnds({ kind: "left" })) {
        keeping.current.saveSoFar();
        return;
      }
      if (message.done !== undefined) {
        keeping.current.finish();
        // Left by a key, the canvas has the keys again: the next ⌘Z is its own.
        if (message.done === "key") focusCanvas(store);
        return;
      }
      clearTimeout(pause.current);
      pause.current = setTimeout(() => keeping.current.saveSoFar(), PAUSE_MS);
      keeping.current.takeIn();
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
      ...(meant === undefined ? {} : { id: meant }),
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
    const what = session.files.has(screen) && session.pageHeld !== screen ? "line" : "page";
    session.say(`${who} deleted this ${what}. What you write is kept.`);
  }, [gone, screen, store]);

  // Somebody else's change of the page comes into the field as it comes; a save held while the
  // last was on its way goes once its answer is in.
  useEffect(() => {
    let { files, writing } = store.getState();
    return store.subscribe((state) => {
      const answered = writing && !state.writing;
      writing = state.writing;
      if (state.files !== files) {
        files = state.files;
        // The field's own save is the page's change here: nobody else's to take in.
        if (!saving.current) keeping.current.takeIn();
      }
      if (answered && saveAfter.current) keeping.current.saveSoFar();
      if (answered) keeping.current.putLook();
    });
  }, [store]);

  // A press outside the design ends it (`textEnds`): the chat, another conversation, the app.
  // In the design its own acts say what begins (`beginElse`), and a floating layer is never one.
  useEffect(() => {
    const onPress = (event: PointerEvent) => {
      const stage = stageOf(store);
      const design = stage === null ? null : designOf(stage);
      if (textEnds({ kind: "press", at: pressAt(event.target, design) })) keeping.current.finish();
    };
    document.addEventListener("pointerdown", onPress, true);
    return () => document.removeEventListener("pointerdown", onPress, true);
  }, [store]);

  // The page going away keeps the words as leaving does.
  useEffect(() => {
    const leave = () => keeping.current.finish();
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      clearTimeout(pause.current);
    };
  }, []);

  /** The card left: the keys go back to the words, what she chose still chosen there. */
  const leaveLink = () => {
    setLinking(null);
    store.getState().frame(screen)?.focus();
  };
  const session = store.getState();
  const pages =
    linking === null
      ? []
      : session.screens
          .filter((one) => designFileKind(one) === "screen")
          .map((file) => ({ file, name: session.screenName(file) }));
  const card =
    linking === null ? null : (
      <LinkCard
        box={linking.box}
        href={linking.href}
        onLeave={leaveLink}
        onPut={(href) => {
          asked.current = {
            mark: { property: "link", value: href },
            base: {},
            range: linking.range,
          };
          putLook();
          leaveLink();
        }}
        pages={pages}
        place={stood?.place ?? { x: 0, y: 0 }}
      />
    );
  if (!stood) return card;
  const { place, box } = stood;
  /**
   * A press on the words, or its drag: the caret goes there in the frame, the keys stay there. The
   * press's count (two a word, three every word) is its click's: a pointer's press counts none.
   */
  const point = (phase: "down" | "move", event: MouseEvent<HTMLDivElement>) => {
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
    <>
      {card}
      <div
        className="absolute top-0 left-0 origin-top-left cursor-text ring-1 ring-info"
        data-canvas-chrome="design"
        onPointerDown={(event) => {
          // The right button: through to her words, for the browser's own menu of them.
          if (event.button === 2) {
            const port = store.getState().frame(screen);
            if (!port?.passPresses) return;
            port.passPresses(true);
            event.currentTarget.style.pointerEvents = "none";
            outline.current = event.currentTarget;
            return;
          }
          if (event.button !== 0) return;
          // The frame keeps the keys: a press here moves its caret, never the focus.
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          point("down", event);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) point("move", event);
        }}
        // The press's own preventDefault holds back the mouse's down; its click still counts.
        onClick={(event) => {
          if (event.detail >= 2) point("down", event);
        }}
        style={{
          transform: `translate(calc(var(--vx) * 1px + ${place.x + box.x}px * var(--vz)), calc(var(--vy) * 1px + ${place.y + box.y}px * var(--vz))) scale(var(--vz))`,
          width: box.width,
          height: box.height,
        }}
      />
    </>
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
