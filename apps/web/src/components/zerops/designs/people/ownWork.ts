/**
 * What a person changed in a design lately, held against what others change after it: where that
 * takes the person's own away, they are told and offered it back, as whoever is overruled in the
 * same moment is. What is theirs is known by the ids their own steps made or set values on, and a
 * later file by its own ids: what stands, and as they left it, takes nothing; no likeness of texts.
 * Each file is also held as it would stand without the person's work, for what bringing it back
 * writes.
 */
import { designFileKind } from "@t3tools/shared/design/format";
import { joinFile } from "@t3tools/shared/design/join";
import type { DesignText } from "@t3tools/shared/design/model";
import { applyOps, type Op } from "@t3tools/shared/design/ops";
import { elementOrder, readScreen } from "@t3tools/shared/design/tree";

import type { DesignSource } from "../source";

/** Work of the person's older than this is the design's by now: changing it takes nothing away. */
const LATELY_MS = 10 * 60_000;

/** What both changed, and what happened to the person's: `gone` taken away by the other, else `both`. */
export type WorkMet = Pick<
  NonNullable<DesignSource["clashes"]>["list"][number],
  "file" | "of" | "label" | "tag" | "id"
> & {
  readonly kind: "gone" | "both";
};

/** The whole file taken away. */
const GONE = (file: string): WorkMet => ({ file, of: "all", label: "", kind: "gone" });

/** What a later change of somebody else's took of the person's in one file. */
export interface WorkTaken {
  readonly file: string;
  /** The file as it stands ("" where it was taken away), and with the person's own back in it. */
  readonly theirs: string;
  readonly mine: string;
  /** The person's things another's change set otherwise ("changed after you"). */
  readonly met: ReadonlyArray<WorkMet>;
  /**
   * The person's things it took away, by id and name: never said by the canvas, its Mate tells
   * who deleted what (`fileSaid`); they are what bringing it back puts back. And those the person
   * had deleted it brought back.
   */
  readonly deleted: ReadonlyArray<{ readonly id: string; readonly label: string }>;
  readonly broughtBack: ReadonlyArray<string>;
  /** Whether `mine` holds the person's own again: a press to bring it back does what it says. */
  readonly backable: boolean;
  /**
   * Where `mine` is made by steps on the page as it stands (`putBack`: her things taken away back
   * as the elements they were, what she had deleted deleted again): those steps, which a press
   * takes.
   */
  readonly ops?: ReadonlyArray<Op>;
}

/** One element of the person's, by its id: what they made, deleted, or set on it lately. */
interface Thing {
  made: boolean;
  deleted: boolean;
  /** The class tokens their steps put on it, and those they took off. */
  readonly put: Set<string>;
  readonly took: Set<string>;
  readonly attrs: Map<string, string | null>;
  /** The words they wrote in it, where a text step wrote them whole. */
  words: string | null;
  /** The line's words as they typed them (runs, inline elements and all), read plain. */
  typed: string | null;
  label: string;
  tag: string;
  at: number;
  /** The last step of the person's on it (`seat:clock`): judged only once the Mate holds it. */
  step: string;
  /** The element as their steps last left it, where it stood: what puts it back as it was. */
  stood: Stood | null;
}

/** An element as a page holds it: its text, its own and its descendants' ids, and its place. */
interface Stood {
  readonly html: string;
  readonly ids: ReadonlyArray<string>;
  readonly parent: string;
  /** The element right before it in its parent; null: the first there. */
  readonly after: string | null;
  /** Its place in the page's document order. */
  readonly order: number;
}

/** A page's elements by id, with what each holds: Layers' name, tag, class tokens, attributes. */
const byId = (file: DesignText) => {
  const elements = new Map<
    string,
    {
      readonly label: string;
      readonly tag: string;
      /**
       * How it writes its look, as a step's ops name it: its class tokens, and `style:<name>` and
       * `style:<name>=<value>` for each inline declaration.
       */
      readonly looks: ReadonlySet<string>;
      readonly attrs: ReadonlyMap<string, string>;
      readonly words: string | null;
      /** All its words, its inline elements' too, as they read: what the person typed in it. */
      readonly plain: string;
      readonly stood: Stood;
    }
  >();
  const ids = file.ids ?? [];
  const tree = readScreen(file.text);
  const order = elementOrder(tree);
  if (order.length !== ids.length) return elements;
  const idOf = new Map(order.map((node, at) => [node, ids[at]!] as const));
  /** An element and all it holds, by their ids in document order. */
  const piece = (node: string): ReadonlyArray<string> => {
    const one = tree.nodes.get(node);
    return [idOf.get(node)!, ...(one?.children ?? []).flatMap(piece)];
  };
  order.forEach((node, at) => {
    const one = tree.nodes.get(node);
    if (one === undefined) return;
    const siblings = one.parent === null ? [] : (tree.nodes.get(one.parent)?.children ?? []);
    const before = siblings[siblings.indexOf(node) - 1];
    elements.set(ids[at]!, {
      label: one.label,
      tag: one.tag,
      looks: new Set([
        ...(one.attributes.get("class") ?? "").split(/\s+/u).filter(Boolean),
        ...[...declarations(one.attributes.get("style"))].flatMap(([prop, value]) => [
          `style:${prop}`,
          `style:${prop}=${value}`,
        ]),
      ]),
      attrs: one.attributes,
      words: one.text,
      plain: file.text
        .slice(one.range[0], one.range[1])
        .replace(/<[^>]*>/gu, "")
        .replace(/\s+/gu, " ")
        .trim(),
      stood: {
        html: file.text.slice(one.range[0], one.range[1]),
        ids: piece(node),
        parent: one.parent === null || one.parent === tree.body ? "body" : idOf.get(one.parent)!,
        after: before === undefined ? null : idOf.get(before)!,
        order: at,
      },
    });
  });
  return elements;
};

/** A class token the person put on (`on`) or took off a thing. */
/** An inline style's declarations by name, as the core reads them. */
const declarations = (style: string | undefined): ReadonlyMap<string, string> =>
  new Map(
    (style ?? "").split(";").flatMap((declaration) => {
      const colon = declaration.indexOf(":");
      const name = colon < 0 ? "" : declaration.slice(0, colon).trim().toLowerCase();
      return name === "" ? [] : [[name, declaration.slice(colon + 1).trim()] as const];
    }),
  );

const mark = (one: Thing, token: string, on: boolean) => {
  (on ? one.took : one.put).delete(token);
  (on ? one.put : one.took).add(token);
};

/** A page or a component's card: what has ids to know things by. */
const hasIds = (file: string) =>
  designFileKind(file) === "screen" || designFileKind(file) === "part";

/**
 * The person's work put back on the page as it stands, as steps by ids: what they had deleted that
 * another brought back (`again`, as it stands) deleted again, by its id, nothing else of the page
 * touched; then their things taken away (`gone`), each put back as the element it was, under its
 * own ids: in their old order, one inside another of hers inside it; under its parent where that
 * stands, right after the element before it where that stands, else at the end of its parent, the
 * page's end where its parent went too (a box with its own place shows where it stood). Null where
 * nothing goes back.
 */
const putBack = (
  file: string,
  page: DesignText,
  gone: ReadonlyMap<string, Stood>,
  again: ReadonlyMap<string, Stood> = new Map(),
): { readonly text: string; readonly ops: ReadonlyArray<Op> } | null => {
  const ids = new Map((page.ids ?? []).map((id, at) => [at, id] as const));
  const standing = new Set(ids.values());
  const tree = readScreen(page.text);
  const order = elementOrder(tree);
  if (order.length !== ids.size) return null;
  const idOf = new Map(order.map((node, at) => [node, ids.get(at)!] as const));
  const ops: Array<Op> = [];
  // One inside another brought back goes with it.
  const within = new Set([...again.values()].flatMap(({ ids: piece }) => piece.slice(1)));
  for (const [id, stood] of again) {
    if (within.has(id)) continue;
    const { html: was, ids: piece, parent, after } = stood;
    ops.push({ op: "delete", id, was, ids: piece, parent, after });
    for (const one of piece) standing.delete(one);
  }
  /** The id of the last element in `parent` as the page stands, its own ones put back included. */
  const lastIn = new Map<string, string>();
  for (const node of order) {
    if (!standing.has(idOf.get(node)!)) continue;
    const one = tree.nodes.get(node)!;
    const parent = one.parent === null || one.parent === tree.body ? "body" : idOf.get(one.parent)!;
    lastIn.set(parent, idOf.get(node)!);
  }
  const inside = new Set([...gone.values()].flatMap(({ ids: piece }) => piece.slice(1)));
  for (const [id, stood] of [...gone].toSorted(([, a], [, b]) => a.order - b.order)) {
    // One inside another of hers taken away comes back inside it, with it.
    if (inside.has(id)) continue;
    const parent = standing.has(stood.parent) ? stood.parent : "body";
    const after =
      stood.parent === parent && stood.after !== null && standing.has(stood.after)
        ? stood.after
        : (lastIn.get(parent) ?? null);
    ops.push({ op: "restore", id, was: stood.html, ids: stood.ids, parent, after });
    for (const one of stood.ids) standing.add(one);
    lastIn.set(parent, id);
  }
  if (ops.length === 0) return null;
  const done = applyOps(file, page.text, ids, ops);
  return done.lost.length === ops.length ? null : { text: done.text, ops };
};

export function ownWork() {
  const files = new Map<string, { readonly without: string; readonly at: number }>();
  /** The person's things by file and id. */
  const things = new Map<string, Map<string, Thing>>();
  const thingAt = (file: string, id: string, now: number): Thing => {
    const here = things.get(file) ?? new Map<string, Thing>();
    things.set(file, here);
    const one = here.get(id) ?? {
      made: false,
      deleted: false,
      put: new Set<string>(),
      took: new Set<string>(),
      attrs: new Map<string, string | null>(),
      words: null,
      typed: null,
      label: "",
      tag: "",
      at: now,
      step: "",
      stood: null,
    };
    one.at = now;
    here.set(id, one);
    return one;
  };
  return {
    /** Whether the person has made or changed a thing of the file here that still stands. */
    holds: (file: string): boolean =>
      [...(things.get(file)?.values() ?? [])].some((thing) => !thing.deleted),
    /** The person changes a file: how it stood and stands; null: not there. */
    changed: (file: string, before: string | null, after: string | null, now: number) => {
      if (after === null) return files.delete(file);
      const held = files.get(file);
      const lately = held !== undefined && now - held.at <= LATELY_MS;
      // A page the person made stood as nothing before it: all it holds is their work.
      return files.set(file, { without: lately ? held.without : (before ?? ""), at: now });
    },
    /**
     * The person's own step's ops on a file, and the file as it shows after it: what of theirs it
     * made, set or deleted, and of what they had, only what still stands so (an undo of their own
     * takes it off).
     */
    stepped: (
      file: string,
      step: { readonly key: string; readonly ops: ReadonlyArray<Op> },
      shown: DesignText | undefined,
      now: number,
    ) => {
      if (!hasIds(file)) return;
      const thingOf = (id: string) => {
        const one = thingAt(file, id, now);
        one.step = step.key;
        return one;
      };
      const present = shown === undefined ? null : byId(shown);
      /** The lines this step typed into: their words, as the page shows them after it. */
      const typedNow = new Set<Thing>();
      for (const op of step.ops) {
        // A page the person made: every thing it brought is theirs, as one they drew.
        if (op.op === "make") for (const id of present?.keys() ?? []) thingOf(id).made = true;
        else if (op.op === "insert") thingOf(op.id).made = true;
        else if (op.op === "delete")
          for (const id of [op.id, ...op.ids]) thingOf(id).deleted = true;
        else if (op.op === "style") {
          const one = thingOf(op.id);
          // An inline declaration is the person's at the value they wrote; one they took away is
          // theirs as none standing.
          for (const token of op.drop)
            if (!token.startsWith("style:")) mark(one, token, false);
            else if (!op.add.includes(token)) mark(one, token, false);
          for (const token of op.add)
            mark(one, token.startsWith("style:") ? `${token}=${op.to ?? ""}` : token, true);
        } else if (op.op === "class") {
          const one = thingOf(op.id);
          mark(one, op.name, op.to);
        } else if (op.op === "attr") thingOf(op.id).attrs.set(op.name, op.to);
        else if (op.op === "text") thingOf(op.id).words = op.to;
        // Words typed into a line, its inline elements among them: the line's, one thing.
        else if (op.op === "runs") typedNow.add(thingOf(op.id));
      }
      const here = things.get(file);
      if (here === undefined) return;
      for (const [id, one] of here) {
        const stands = present?.get(id);
        // What stands no longer as the person's own steps left it (their own undo, a later step of
        // theirs) is not theirs to be told of; but a thing they made and took back with their own
        // undo is theirs as deleted: somebody bringing it back tells them so.
        if (one.deleted ? stands !== undefined : stands === undefined) {
          if (!one.deleted && one.made && step.ops.some((op) => op.op === "undo")) {
            one.deleted = true;
            continue;
          }
          here.delete(id);
          continue;
        }
        if (stands === undefined) continue;
        one.label = stands.label;
        one.tag = stands.tag;
        one.stood = stands.stood;
        for (const token of one.put) if (!stands.looks.has(token)) one.put.delete(token);
        for (const token of one.took) if (stands.looks.has(token)) one.took.delete(token);
        for (const [name, value] of one.attrs)
          if ((stands.attrs.get(name) ?? null) !== value) one.attrs.delete(name);
        if (one.words !== null && stands.words !== one.words) one.words = null;
        // The line as their typing left it; their own undo of it, or a later change of its words,
        // makes those words no longer theirs.
        if (typedNow.has(one)) one.typed = stands.plain;
        else if (one.typed !== null && stands.plain !== one.typed) one.typed = null;
      }
    },
    /** What was held under `was` is `file` now. */
    renamed: (was: string, file: string) => {
      const held = files.get(was);
      files.delete(was);
      if (held !== undefined) files.set(file, held);
      const own = things.get(was);
      things.delete(was);
      if (own !== undefined) things.set(file, own);
    },
    /**
     * Somebody else changed a file; what that took of the person's, or null: by the file's ids,
     * each thing of theirs taken away, brought back after they deleted it, or set otherwise.
     */
    changedBy: (
      file: string,
      before: string | null,
      /** Null: the page is gone, taken away or another make standing under its name. */
      after: DesignText | null,
      now: number,
      /**
       * Whether the Mate holds a step of the person's (`seat:clock`): a later file that lacks what a
       * step on its way did was made before it, and takes nothing.
       */
      holds: (step: string) => boolean = () => true,
    ): WorkTaken | null => {
      const held = files.get(file);
      // The page itself taken away under the person's recent work: theirs is nothing at all.
      if (after === null) {
        const lately = held !== undefined && now - held.at <= LATELY_MS;
        files.delete(file);
        things.delete(file);
        return lately && before !== null
          ? {
              file,
              theirs: "",
              mine: before,
              met: [GONE(file)],
              deleted: [],
              broughtBack: [],
              backable: true,
            }
          : null;
      }
      if (held !== undefined && before !== null) {
        const without =
          now - held.at > LATELY_MS
            ? undefined
            : joinFile(file, before, held.without, after.text)?.text;
        if (without === undefined) files.delete(file);
        else files.set(file, { ...held, without });
      }
      const here = things.get(file);
      if (here === undefined || !hasIds(file)) return null;
      const stands = byId(after);
      if (stands.size === 0 && (after.ids?.length ?? 0) > 0) return null;
      const met: Array<WorkMet> = [];
      const deleted: Array<{ readonly id: string; readonly label: string }> = [];
      const broughtBack: Array<string> = [];
      /** Her things taken away, each as it stood; those she had deleted brought back, as they stand. */
      const gone = new Map<string, Stood>();
      const again = new Map<string, Stood>();
      for (const [id, one] of here) {
        if (now - one.at > LATELY_MS) {
          here.delete(id);
          continue;
        }
        if (!holds(one.step)) continue;
        const standing = stands.get(id);
        const said = { file, label: one.label, tag: one.tag };
        if (one.deleted) {
          if (standing !== undefined) {
            broughtBack.push(standing.label);
            again.set(id, standing.stood);
            here.delete(id);
          }
          continue;
        }
        if (standing === undefined) {
          // Its box taken away takes it too: each told once, by what took them.
          if (
            one.made ||
            one.put.size + one.took.size + one.attrs.size > 0 ||
            one.words !== null ||
            one.typed !== null
          ) {
            deleted.push({ id, label: one.label });
            if (one.stood !== null) gone.set(id, one.stood);
          }
          here.delete(id);
          continue;
        }
        const otherwise =
          [...one.put].some((token) => !standing.looks.has(token)) ||
          [...one.took].some((token) => standing.looks.has(token)) ||
          [...one.attrs].some(([name, value]) => (standing.attrs.get(name) ?? null) !== value);
        const written = one.words !== null && standing.words !== one.words;
        if (otherwise || written) {
          met.push({
            ...said,
            id,
            label: standing.label,
            of: written ? "words" : "look",
            kind: "both",
          });
          // Its look is theirs now; what the person made stays theirs to be told of.
          if (one.made) {
            one.put.clear();
            one.took.clear();
            one.attrs.clear();
            one.words = null;
            one.typed = null;
          } else here.delete(id);
        }
      }
      if (met.length + deleted.length + broughtBack.length === 0) return null;
      // What bringing it back writes: the person's work put on the file as it stands.
      const kept =
        held === undefined || before === null
          ? null
          : joinFile(file, held.without, after.text, before);
      // A press brings back only what the text it writes holds again, and the page lacks now.
      const has = (text: string, label: string) =>
        [...readScreen(text).nodes.values()].filter((node) => node.label === label).length;
      const brings = (text: string) =>
        deleted.every(({ label }) => has(text, label) > has(after.text, label)) &&
        broughtBack.every((label) => has(text, label) < has(after.text, label));
      // A page rewritten whole places nothing of hers by its text: what was taken away comes back
      // as the elements it was, under their own ids, where it stood (`putBack`). What she had
      // deleted, brought back, goes again by its id alone: never by a text, which would take the
      // other's writing beside it too; but where the write also set a thing of hers otherwise, the
      // way back is the text that brings that back too (the Mate's line of it presses it).
      const taking = met.length === 0 ? again : new Map<string, Stood>();
      const back =
        taking.size > 0 || (gone.size > 0 && (kept === null || !brings(kept.text)))
          ? putBack(file, after, gone, taking)
          : null;
      const mine = back?.text ?? kept?.text ?? before ?? after.text;
      const backable = (kept !== null || back !== null) && brings(mine);
      return {
        file,
        theirs: after.text,
        mine,
        met,
        deleted,
        broughtBack,
        backable,
        ...(back === null ? {} : { ops: back.ops }),
      };
    },
  };
}
