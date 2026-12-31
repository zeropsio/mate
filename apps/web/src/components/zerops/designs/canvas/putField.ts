/**
 * The fields a person puts on a page by hand, so a condition has something to wait on: a text
 * field, a tick box, a choice, a list and a button. Each is plain HTML with a name of its own
 * and words a condition reads it by ("Your name is filled in"), in the design's own look: its
 * own component of that name where it has one (`x-button`), else its theme's colours and
 * corner. It goes after what is selected (before a press, which waits on it), else at the end
 * of the selected page, else of the page in the middle of the view, and is selected there.
 */
import { designFileKind, THEME_FILE } from "@t3tools/shared/design/format";
import { newFieldName } from "@t3tools/shared/design/io/conditions";
import { pressOf } from "@t3tools/shared/design/io/play";
import { readTokens } from "@t3tools/shared/design/tokens";
import { followNodes } from "@t3tools/shared/design/tree";
import type { NodeId, ScreenEdit } from "@t3tools/shared/design/model";

import { chosenIn, screenBox, type DesignSession, type DesignSessionStore } from "../designSession";
import { toWorld } from "./geometry";

export const FIELD_KINDS = ["text", "check", "choice", "list", "button"] as const;
export type FieldKind = (typeof FIELD_KINDS)[number];

/** Each kind as the tools and ⌘P name it. */
export const FIELD_NAMES: Readonly<Record<FieldKind, string>> = {
  text: "Text field",
  check: "Tick box",
  choice: "Choice",
  list: "List",
  button: "Button",
};

/** The design's own look for a field: its colours and corner where its theme names them. */
function lookOf(session: Pick<DesignSession, "files">) {
  const names = new Set(
    readTokens(session.files.get(THEME_FILE)?.text ?? "").tokens.map((token) => token.name),
  );
  const colour = (wanted: ReadonlyArray<string>, plain: string) =>
    wanted.find((name) => names.has(`--color-${name}`)) ?? plain;
  const corner = ["field", "input", "control", "card"].find((name) =>
    names.has(`--radius-${name}`),
  );
  return {
    line: colour(["line", "border", "input"], "stone-300"),
    field: colour(["card", "surface", "background", "ground"], "white"),
    ink: colour(["ink", "foreground", "text"], "stone-900"),
    brand: colour(["brand", "primary", "accent"], "stone-900"),
    onBrand: colour(["brand-ink", "on-brand", "primary-foreground"], "white"),
    corner: corner === undefined ? "rounded-md" : `rounded-${corner}`,
  };
}

/** A field's markup, named with a name no element of the design has. */
function fieldMarkup(kind: FieldKind, session: Pick<DesignSession, "files" | "screens" | "tree">) {
  const taken = new Set(
    session.screens.flatMap((file) =>
      [...(session.tree(file)?.nodes.values() ?? [])].flatMap((node) => {
        const own = node.attributes.get("name")?.trim();
        return own ? [own] : [];
      }),
    ),
  );
  const name = (words: string) => newFieldName(words, taken);
  const look = lookOf(session);
  const box = `${look.corner} border border-${look.line} bg-${look.field} px-3 py-2 text-${look.ink}`;
  switch (kind) {
    case "text":
      return `<label class="flex flex-col gap-1 text-sm text-${look.ink}">Your name<input name="${name("Your name")}" class="${box}"></label>`;
    case "check":
      return `<label class="flex items-center gap-2 text-sm text-${look.ink}"><input type="checkbox" name="${name("I agree")}" class="size-4 accent-${look.brand}">I agree</label>`;
    case "choice": {
      const group = name("Which one");
      const option = (value: string, words: string, checked: boolean) =>
        `<label class="flex items-center gap-2"><input type="radio" name="${group}" value="${value}"${checked ? " checked" : ""} class="size-4 accent-${look.brand}">${words}</label>`;
      return `<fieldset class="flex flex-col gap-1 text-sm text-${look.ink}"><legend class="mb-1 font-medium">Which one?</legend>${option("first", "The first", true)}${option("second", "The second", false)}</fieldset>`;
    }
    case "list":
      return `<label class="flex flex-col gap-1 text-sm text-${look.ink}">Pick one<select name="${name("Pick one")}" class="${box}"><option value="first">The first</option><option value="second">The second</option></select></label>`;
    case "button":
      // The design's own button, where it has one.
      return session.files.has("parts/button.html")
        ? `<x-button name="${name("Continue")}">Continue</x-button>`
        : `<button name="${name("Continue")}" class="${look.corner} bg-${look.brand} px-4 py-2 text-sm font-medium text-${look.onBrand}">Continue</button>`;
  }
}

/** Where a field goes: the page and the place in its holder. */
function placeOf(
  session: DesignSession,
): { readonly screen: string; readonly parent: NodeId; readonly index: number } | null {
  const { selection } = session;
  const screens = session.screens.filter((file) => designFileKind(file) === "screen");
  const atEnd = (screen: string) => {
    const tree = session.tree(screen);
    return tree === null
      ? null
      : { screen, parent: tree.body, index: tree.nodes.get(tree.body)?.children.length ?? 0 };
  };
  if (selection.kind === "nodes") {
    const tree = session.tree(selection.screen);
    const node = tree?.nodes.get(selection.nodes[0]!);
    if (!tree || !node) return null;
    if (node.id === tree.body || node.parent === null) return atEnd(selection.screen);
    const holder = tree.nodes.get(node.parent)!;
    // Before a press, which then waits on it; after anything else.
    const before = pressOf(node.tag, node.attributes, screens) !== null;
    const at = holder.children.indexOf(node.id);
    return { screen: selection.screen, parent: holder.id, index: before ? at : at + 1 };
  }
  if (selection.kind === "screens" && selection.screens[0] !== undefined)
    return atEnd(selection.screens[0]);
  // The page in the middle of the view.
  const { view, viewport, insetLeft, insetRight } = session;
  const middle = toWorld(view, {
    x: (insetLeft + viewport.width - insetRight) / 2,
    y: viewport.height / 2,
  });
  const nearest = screens
    .flatMap((screen) => {
      const box = screenBox(session, screen);
      return box === null
        ? []
        : [
            {
              screen,
              far: Math.hypot(
                box.x + box.width / 2 - middle.x,
                box.y + Math.min(box.height, 900) / 2 - middle.y,
              ),
            },
          ];
    })
    .toSorted((a, b) => a.far - b.far)[0];
  return nearest === undefined ? null : atEnd(nearest.screen);
}

/** Whether a field can be put now: one who may edit, with a page to put it on. */
export const canPutField = (session: DesignSession) =>
  session.mayEdit && session.screens.some((file) => designFileKind(file) === "screen");

/**
 * Puts a field of `kind` on the page, in one undo step, and selects it; `keep`: what was selected
 * stays so (a press whose When is being chosen).
 */
export function putField(store: DesignSessionStore, kind: FieldKind, keep = false): void {
  const session = store.getState();
  const place = placeOf(session);
  if (place === null) {
    session.say("A field goes on a page: put a page on the canvas first.");
    return;
  }
  const edit: ScreenEdit = {
    kind: "insert",
    parent: place.parent,
    index: place.index,
    html: fieldMarkup(kind, session),
  };
  const before = session.tree(place.screen);
  const kept = session.selection;
  const applied = session.edit(place.screen, edit);
  if (!applied) return;
  if (!keep) {
    // What it put, by its ids on the page as it stands now (`chosenIn`), never by its place.
    const put = chosenIn(store.getState().files.get(place.screen), applied);
    if (put.length > 0)
      store.getState().select({ kind: "nodes", screen: place.screen, nodes: put });
    return;
  }
  // What was selected stays so, under the names the page now gives it.
  const after = store.getState().tree(place.screen);
  if (kept.kind !== "nodes" || before === null || after === null) return;
  const map = followNodes(before, after, kept.nodes);
  const nodes = kept.nodes.flatMap((node) => map.get(node) ?? []);
  if (nodes.length > 0) store.getState().select({ kind: "nodes", screen: kept.screen, nodes });
}
