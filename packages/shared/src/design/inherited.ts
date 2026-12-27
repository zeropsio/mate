/**
 * What a thing takes from what holds it: its type and ink come from the elements around it unless
 * it says them itself. Taken out of them (onto the empty ground, into another page) it carries
 * what they gave it, so it looks the same where it lands.
 */
import { readDeclarations } from "./edit.ts";
import type { NodeId, ScreenTree } from "./model.ts";
import { probesFor, splitVariants, tailwindClasses } from "./utilities.ts";

/** What an element takes from the elements around it unless it says it itself. */
const INHERITED = [
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "line-height",
  "letter-spacing",
  "color",
  "text-transform",
] as const;

export interface InheritedLook {
  /** The classes (with their widths and states, `md:text-7xl`) that say it, nearest first. */
  readonly classes: ReadonlyArray<string>;
  /** What the elements' own `style` says of it. */
  readonly style: Readonly<Record<string, string>>;
}

/**
 * What the elements around `node` give it of what it inherits and does not say itself, a nearer
 * element's word winning: up to its page's body, or with the body too (`withBody`) where it goes
 * onto a page whose body may say otherwise.
 */
export function inheritedLook(
  tree: ScreenTree,
  node: NodeId,
  theme: string | null,
  withBody = false,
): InheritedLook {
  const tailwind = tailwindClasses(theme);
  const sets = (token: string) => {
    const { utility } = splitVariants(token);
    return INHERITED.filter((property) =>
      probesFor(property).some(
        (probe) => tailwind.isReplacedBy(utility, probe) || tailwind.isReplacedBy(probe, utility),
      ),
    );
  };
  const said = (id: NodeId) => {
    const element = tree.nodes.get(id);
    const tokens = (element?.attributes.get("class") ?? "").split(/\s+/u).filter(Boolean);
    const declared = readDeclarations(element?.attributes.get("style") ?? "");
    return { tokens, declared };
  };
  const own = said(node);
  const covered = new Set<string>([
    ...own.tokens.flatMap(sets),
    ...INHERITED.filter((property) => own.declared.has(property)),
  ]);
  const classes: string[] = [];
  const style: Record<string, string> = {};
  for (
    let at = tree.nodes.get(node)?.parent ?? null;
    at !== null && (withBody || at !== tree.body);
    at = tree.nodes.get(at)?.parent ?? null
  ) {
    const { tokens, declared } = said(at);
    const here = new Set<string>();
    for (const token of tokens) {
      const gives = sets(token).filter((property) => !covered.has(property));
      if (gives.length === 0) continue;
      classes.push(token);
      for (const property of gives) here.add(property);
    }
    for (const property of INHERITED) {
      const value = declared.get(property);
      if (value === undefined || covered.has(property) || here.has(property)) continue;
      style[property] = value;
      here.add(property);
    }
    for (const property of here) covered.add(property);
  }
  return { classes, style };
}
