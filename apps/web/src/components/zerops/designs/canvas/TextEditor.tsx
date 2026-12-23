/**
 * Words typed in place: a field laid exactly over the element in its own font, while the frame
 * hides the element's words and follows the field's, so the page reflows as the person types.
 * Enter, Escape and leaving all keep the words (⇧Enter breaks the line); ⌘Z takes them back.
 * Inline elements (a link, an emphasis) stand in the editor and stay in the file as written. Words
 * that are one of a component's fields set that field's default (`componentField.ts`).
 */
import { memo, useEffect, useRef, useState } from "react";

import { applyEdit } from "@t3tools/shared/design/edit";
import { THEME_FILE } from "@t3tools/shared/design/format";
import { joinFile } from "@t3tools/shared/design/join";
import type { Box, NodeId, ScreenEdit, ScreenTree, WordRun } from "@t3tools/shared/design/model";
import { followNodes, nodeSource, readScreen } from "@t3tools/shared/design/tree";

import {
  useDesignSession,
  useDesignSessionStore,
  useScreenBox,
  type DesignSessionStore,
  type EditingText,
} from "../designSession";
import type { NodeLook } from "../frame/protocol";
import { changedBy } from "../people/whoWrote";
import { componentFieldOf } from "./componentField";
import { innerElement, writeInnerWords } from "./instanceSets";

const FONT_PROPERTIES = [
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "line-height",
  "letter-spacing",
  "text-align",
  "text-transform",
  "color",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "white-space",
] as const;

export const TextEditor = memo(function TextEditor() {
  const editing = useDesignSession((s) => s.editingText);
  return editing && <Field editing={editing} key={editing.id} />;
});

/** Inline elements the editor shows as they are; any other stands as a plain span. */
const INLINE_TAGS = new Set([
  "a",
  "abbr",
  "b",
  "code",
  "em",
  "i",
  "kbd",
  "mark",
  "q",
  "s",
  "small",
  "span",
  "strong",
  "sub",
  "sup",
  "time",
  "u",
]);

/** What stands among words as one thing: a drawing, a picture, a component in use. */
const isThing = (tag: string) =>
  tag === "svg" || tag === "img" || tag === "picture" || (tag.startsWith("x-") && tag !== "x-set");

/** How a thing among the words shows in the field: a quiet square of the line's own height. */
const THING_LOOK = "inline-block size-[1em] rounded-mark bg-foreground/15 align-[-0.12em]";

const countInside = (tree: ScreenTree, node: NodeId): number =>
  (tree.nodes.get(node)?.children ?? []).reduce(
    (count, child) => count + 1 + countInside(tree, child),
    0,
  );

/**
 * The element's words with its inline elements, built anew in the editor: tags and words only,
 * each element named by its node, never the file's own attributes (they would run here).
 */
function wordsOf(text: string, tree: ScreenTree, node: NodeId): DocumentFragment {
  const fragment = document.createDocumentFragment();
  const parsed = new DOMParser().parseFromString(nodeSource(text, tree, node), "text/html").body
    .firstElementChild;
  if (!parsed) return fragment;
  // The tree's nodes inside it, in reading order, are the parsed elements in reading order.
  const ids: NodeId[] = [];
  const visit = (id: NodeId) => {
    for (const child of tree.nodes.get(id)?.children ?? []) {
      ids.push(child);
      visit(child);
    }
  };
  visit(node);
  let next = 0;
  const copy = (from: Node, into: Node) => {
    for (const child of Array.from(from.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        into.appendChild(document.createTextNode(child.nodeValue ?? ""));
      } else if (child instanceof Element) {
        const tag = child.tagName.toLowerCase();
        const id = ids[next++];
        // A thing that is no words (an icon, a picture, a component) stands as one thing: its
        // place among the words is kept, nothing is typed in it, and it is written as it was.
        if (id !== undefined && tree.nodes.get(id) && isThing(tag)) {
          const thing = document.createElement("span");
          thing.setAttribute("data-node", id);
          thing.setAttribute("data-kept", "");
          thing.contentEditable = "false";
          thing.className = THING_LOOK;
          // What it holds are elements of its own: they are passed over, not laid.
          next += countInside(tree, id);
          into.appendChild(thing);
          continue;
        }
        const made = document.createElement(
          tag === "br" ? "br" : INLINE_TAGS.has(tag) ? tag : "span",
        );
        if (id) made.setAttribute("data-node", id);
        if (tag !== "br") copy(child, made);
        into.appendChild(made);
      }
    }
  };
  copy(parsed, fragment);
  return fragment;
}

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

/** Plain words of what the editor holds, for the page to lay out while typing. */
const plainOf = (element: HTMLElement) => element.innerText.replace(/\n$/u, "");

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
  const away = now === undefined || gone === true;
  const both = away ? null : joinFile(screen, laid.text, mine, now);
  if (both !== null && both.met.length === 0) {
    session.changeDesign({
      files: [
        {
          file: screen,
          apply: (text) =>
            text === null ? undefined : joinFile(screen, laid.text, mine, text)?.text,
          refused: `This screen was drawn anew while you wrote. Your words were: ${words}`,
        },
      ],
      typing,
    });
    return true;
  }
  if (!done) return false;
  const own = away ? mine : joinFile(screen, laid.text, now, mine)?.text;
  if (own === undefined) {
    session.say(`This screen was drawn anew while you wrote. Your words were: ${words}`);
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
 * The field over one element, which it follows as other people's changes move it. Deleted under the
 * person's hands, the field stands where it was until they are done.
 */
function Field({ editing }: { readonly editing: EditingText }) {
  const { screen, node, gone } = editing;
  const store = useDesignSessionStore();
  const placeNow = useScreenBox(screen);
  const measured = useDesignSession((s) => s.boxes.get(screen)?.[node] ?? null);
  const text = useDesignSession((s) => s.files.get(screen)?.text);
  const [look, setLook] = useState<NodeLook | null>(null);
  // Its box as the frame measures it; until the first measure comes (a screen just made), its look's.
  const boxNow = measured ?? look?.box ?? null;
  // Once it stood it keeps standing where it last did: a place missing for a moment never makes the
  // field anew under the typing, and a deleted element has none any more.
  const [stood, setStood] = useState<{ readonly place: Box; readonly box: Box } | null>(null);
  if (!gone && placeNow && boxNow && (stood?.place !== placeNow || stood.box !== boxNow))
    setStood({ place: placeNow, box: boxNow });
  const field = useRef<HTMLDivElement>(null);
  const settled = useRef(false);
  const laid = useRef<Laid | null>(null);

  // The frame hides the element's words while the field stands over it. Leaving keeps what was
  // typed: the field's blur says so (a press elsewhere takes the focus first), never the cleanup,
  // which React also runs once at mount in development.
  const [first] = useState(node);
  useEffect(() => {
    const port = store.getState().frame(screen);
    if (!port) return;
    let current = true;
    // Its look first, as it shows; then the frame hides its words under the field.
    void port.looks([first]).then(([found]) => {
      if (current && found) setLook(found);
    });
    port.post({ kind: "text-edit", node: first });
    return () => {
      current = false;
      if (!settled.current) port.post({ kind: "text-edit", node: null });
    };
  }, [screen, first, store]);
  // Drawn anew under the field, the page is told again what stands in it.
  useEffect(() => {
    if (gone || text === undefined || !laid.current || !field.current) return;
    const words = plainOf(field.current);
    store.getState().frame(screen)?.post({ kind: "text-edit", node, text: words });
  }, [gone, node, screen, store, text]);
  useEffect(() => {
    if (!gone) return;
    const session = store.getState();
    const who = changedBy(session, screen) ?? "Someone";
    session.say(`${who} deleted this line. What you write is kept.`);
  }, [gone, screen, store]);

  // The words go in once the field stands (its look and its box may come in either order), and
  // every word is selected.
  const stands = stood !== null && look !== null;
  useEffect(() => {
    const element = field.current;
    if (!stands || !element || laid.current) return;
    const session = store.getState();
    const text = session.files.get(screen)?.text;
    const tree = session.tree(screen);
    if (text === undefined || !tree) return;
    // Inside an instance: the words it shows there, its own or the component's.
    const inner = innerElement(store.getState(), screen, node);
    const named = inner ? null : componentFieldOf(text, tree, node);
    element.appendChild(
      inner
        ? // Its words with the marks around them, as its set or its component writes them.
          inner.wordsAt === null
          ? document.createTextNode(inner.words)
          : wordsOf(inner.wordsAt.text, inner.wordsAt.tree, inner.wordsAt.node)
        : named
          ? document.createTextNode(named.value)
          : wordsOf(text, tree, node),
    );
    laid.current = {
      words: typedOf(element),
      text,
      node,
      named: (inline) => inline,
      field: named && { template: named.template, name: named.name },
    };
    element.focus({ preventScroll: true });
    // The cursor stands where the person pressed for it; opened another way, every word is
    // selected. The field lies over the words in their own font, so the point is the same point.
    const pressed = editing.at
      ? (document.caretRangeFromPoint?.(editing.at.x, editing.at.y) ?? null)
      : null;
    const range =
      pressed !== null && element.contains(pressed.startContainer)
        ? pressed
        : document.createRange();
    if (range !== pressed) range.selectNodeContents(element);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    // Asked for once: the same field laid again never moves the cursor.
  }, [stands, node, screen, store]); // eslint-disable-line react-hooks/exhaustive-deps

  const pause = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Saves what was typed so far and types on: what follows is a change of what was saved. */
  const saveSoFar = () => {
    const element = field.current;
    const was = laid.current;
    // An instance's words are saved as the field is left: its set may be no element yet.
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
    const element = field.current;
    if (element && laid.current) {
      const plain = plainOf(element);
      const inner = gone ? null : innerElement(session, screen, node);
      let kept = inner !== null;
      if (inner !== null) writeInnerWords(store, screen, inner, typedOf(element), runsOf(element));
      else if (!node.includes("/")) kept = keepWords(store, editing, laid.current, element, true);
      else if (typedOf(element) !== laid.current.words)
        session.say(`What you wrote in was deleted. Your words were: ${quoted(typedOf(element))}`);
      // Kept, they stay on the page until the file's change arrives; else it shows what stands.
      session
        .frame(screen)
        ?.post({ kind: "text-edit", node: null, ...(kept ? { text: plain } : {}) });
    }
    if (session.editingText?.id === editing.id) session.setEditingText(null);
  };

  // The page going away keeps the words as leaving the field does.
  const keeping = useRef({ saveSoFar, finish });
  useEffect(() => {
    keeping.current = { saveSoFar, finish };
  });
  useEffect(() => {
    const leave = () => keeping.current.finish();
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      clearTimeout(pause.current);
    };
  }, []);

  if (!stood || !look) return null;
  const { place, box } = stood;
  const style: Record<string, string> = {};
  for (const property of FONT_PROPERTIES) {
    style[property.replace(/-(\w)/gu, (_, letter: string) => letter.toUpperCase())] =
      look.style[property] ?? "";
  }
  // Words a row centres (a button's) stand in the field's middle too, as they do on the page.
  const centred =
    (look.style["display"] ?? "").includes("flex") &&
    !(look.style["flex-direction"] ?? "").startsWith("column") &&
    look.style["align-items"] === "center";
  return (
    <div
      className={`absolute top-0 left-0 origin-top-left ring-1 ring-info ${centred ? "flex flex-col justify-center" : ""}`}
      data-canvas-chrome
      style={{
        transform: `translate(calc(var(--vx) * 1px + ${place.x + box.x}px * var(--vz)), calc(var(--vy) * 1px + ${place.y + box.y}px * var(--vz))) scale(var(--vz))`,
        width: box.width,
        minHeight: box.height,
        // Its element is gone and the page closed up under it: the words stand on the page's ground.
        ...(gone ? { background: look.ground ?? "white" } : {}),
      }}
    >
      <div
        aria-label="Text"
        aria-multiline="true"
        className="outline-none"
        contentEditable
        onBlur={finish}
        onInput={(event) => {
          clearTimeout(pause.current);
          pause.current = setTimeout(() => keeping.current.saveSoFar(), PAUSE_MS);
          if (gone) return;
          store
            .getState()
            .frame(screen)
            ?.post({ kind: "text-edit", node, text: plainOf(event.currentTarget) });
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          // Escape and Enter both keep what was typed, as in Figma: ⌘Z takes it back.
          if (event.key === "Escape" || (event.key === "Enter" && !event.shiftKey)) {
            event.preventDefault();
            finish();
            // The canvas has the keys again: the next ⌘Z is its own.
            event.currentTarget
              .closest<HTMLElement>('[role="application"]')
              ?.focus({ preventScroll: true });
          }
        }}
        onPaste={(event) => {
          // Pasted words come in plain: no markup from elsewhere enters the file this way.
          event.preventDefault();
          const words = event.clipboardData.getData("text/plain");
          const selection = window.getSelection();
          if (!selection || selection.rangeCount === 0) return;
          const range = selection.getRangeAt(0);
          range.deleteContents();
          const lines = words.split(/\r?\n/u);
          const fragment = document.createDocumentFragment();
          lines.forEach((line, index) => {
            if (index > 0) fragment.appendChild(document.createElement("br"));
            fragment.appendChild(document.createTextNode(line));
          });
          const last = fragment.lastChild;
          range.insertNode(fragment);
          if (last) {
            range.setStartAfter(last);
            range.collapse(true);
            selection.removeAllRanges();
            selection.addRange(range);
          }
          event.currentTarget.dispatchEvent(new Event("input", { bubbles: true }));
        }}
        ref={field}
        role="textbox"
        spellCheck={false}
        // The element's own type, so the words stand exactly where the page draws them.
        style={{ ...style, caretColor: look.style.color }}
        suppressContentEditableWarning
        tabIndex={0}
      />
    </div>
  );
}
