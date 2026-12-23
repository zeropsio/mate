/**
 * Words typed in place: a field laid exactly over the element in its own font, while the frame
 * hides the element's words and follows the field's, so the page reflows as the person types.
 * Enter, Escape and leaving all keep the words (⇧Enter breaks the line); ⌘Z takes them back.
 * Inline elements (a link, an emphasis) stand in the editor and stay in the file as written. Words
 * that are one of a component's fields set that field's default (`componentField.ts`).
 */
import { memo, useEffect, useRef, useState } from "react";

import type { NodeId, ScreenTree, WordRun } from "@t3tools/shared/design/model";
import { nodeSource } from "@t3tools/shared/design/tree";

import { useDesignSession, useDesignSessionStore, useScreenBox } from "../designSession";
import type { NodeLook } from "../frame/protocol";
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
  if (!editing) return null;
  return (
    <Field key={`${editing.screen}:${editing.node}`} node={editing.node} screen={editing.screen} />
  );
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
        const made = document.createElement(
          tag === "br" ? "br" : INLINE_TAGS.has(tag) ? tag : "span",
        );
        const id = ids[next++];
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
      else if (node) push({ node, runs: runsOf(child) });
      // An element the browser made while typing stands for its words alone.
      else for (const run of runsOf(child)) push(run);
    }
  }
  return runs;
}

/** Plain words of what the editor holds, for the page to lay out while typing. */
const plainOf = (element: HTMLElement) => element.innerText.replace(/\n$/u, "");

function Field({ screen, node }: { readonly screen: string; readonly node: string }) {
  const store = useDesignSessionStore();
  const place = useScreenBox(screen);
  const measured = useDesignSession((s) => s.boxes.get(screen)?.[node] ?? null);
  const [look, setLook] = useState<NodeLook | null>(null);
  // Its box as the frame measures it; until the first measure comes (a screen just made), its look's.
  const box = measured ?? look?.box ?? null;
  const field = useRef<HTMLDivElement>(null);
  const settled = useRef(false);

  // The frame hides the element's words while the field stands over it. Leaving keeps what was
  // typed: the field's blur says so (a press elsewhere takes the focus first), never the cleanup,
  // which React also runs once at mount in development.
  useEffect(() => {
    const port = store.getState().frame(screen);
    if (!port) return;
    let current = true;
    // Its look first, as it shows; then the frame hides its words under the field.
    void port.looks([node]).then(([found]) => {
      if (current) setLook(found ?? null);
    });
    port.post({ kind: "text-edit", node });
    return () => {
      current = false;
      if (!settled.current) port.post({ kind: "text-edit", node: null });
    };
  }, [screen, node, store]);

  // The words go in once the field stands (its look and its box may come in either order), and
  // every word is selected.
  // Once it stood it keeps standing where it last stood: a place, box or look missing for a moment
  // (a write coming back) never makes the field anew under the typing, which lost its first letters.
  const now = place !== null && box !== null && look !== null ? { place, box, look } : null;
  const [stood, setStood] = useState(now);
  if (
    now !== null &&
    (stood === null ||
      now.place !== stood.place ||
      now.box !== stood.box ||
      now.look !== stood.look)
  ) {
    setStood(now);
  }
  const shown = now ?? stood;
  const stands = shown !== null;
  useEffect(() => {
    const element = field.current;
    if (!stands || !element || element.childNodes.length > 0) return;
    const session = store.getState();
    const text = session.files.get(screen)?.text;
    const tree = session.tree(screen);
    if (text === undefined || !tree) return;
    // Inside an instance: the words it shows there, its own or the component's.
    const inner = innerElement(store.getState(), screen, node);
    const named = inner ? null : componentFieldOf(text, tree, node);
    element.appendChild(
      inner
        ? document.createTextNode(inner.words)
        : named
          ? document.createTextNode(named.value)
          : wordsOf(text, tree, node),
    );
    element.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }, [stands, node, screen, store]);

  /** Keeps what was typed; unchanged words come back as the same text: no write, no undo step. */
  const finish = () => {
    if (settled.current) return;
    settled.current = true;
    const session = store.getState();
    const element = field.current;
    if (element) {
      const plain = plainOf(element);
      session.frame(screen)?.post({ kind: "text-edit", node: null, text: plain });
      const text = session.files.get(screen)?.text;
      const tree = session.tree(screen);
      const inner = innerElement(store.getState(), screen, node);
      const named =
        inner !== null || text === undefined || !tree ? null : componentFieldOf(text, tree, node);
      if (inner !== null) writeInnerWords(store, screen, inner, plain);
      else if (named === null) session.edit(screen, { kind: "words", node, runs: runsOf(element) });
      else if (plain !== named.value) {
        session.edit(screen, {
          kind: "attribute",
          nodes: [named.template],
          name: named.name,
          value: plain,
        });
      }
    }
    if (session.editingText?.node === node) session.setEditingText(null);
  };

  if (shown === null) return null;
  const { place: at, box: where, look: seen } = shown;
  const style: Record<string, string> = {};
  for (const property of FONT_PROPERTIES) {
    style[property.replace(/-(\w)/gu, (_, letter: string) => letter.toUpperCase())] =
      seen.style[property] ?? "";
  }
  // Words a row centres (a button's) stand in the field's middle too, as they do on the page.
  const centred =
    (seen.style["display"] ?? "").includes("flex") &&
    !(seen.style["flex-direction"] ?? "").startsWith("column") &&
    seen.style["align-items"] === "center";
  return (
    <div
      className={`absolute top-0 left-0 origin-top-left ring-1 ring-info ${centred ? "flex flex-col justify-center" : ""}`}
      data-canvas-chrome
      style={{
        transform: `translate(calc(var(--vx) * 1px + ${at.x + where.x}px * var(--vz)), calc(var(--vy) * 1px + ${at.y + where.y}px * var(--vz))) scale(var(--vz))`,
        width: where.width,
        minHeight: where.height,
      }}
    >
      <div
        aria-label="Text"
        aria-multiline="true"
        className="outline-none"
        contentEditable
        onBlur={finish}
        onInput={(event) => {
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
        style={{ ...style, caretColor: seen.style.color }}
        suppressContentEditableWarning
        tabIndex={0}
      />
    </div>
  );
}
