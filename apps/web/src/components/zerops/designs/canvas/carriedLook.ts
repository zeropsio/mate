/**
 * A copy's look on the canvas's clipboard (`carry.ts`): what the copied markup needs to look in
 * another design as it looked here, beside it under `LOOK_TYPE`, and what a paste brings of it
 * into the design it lands in. Never an address of the design it came from.
 */
import TAILWIND_THEME from "tailwindcss/theme.css?raw";

import {
  carryLook,
  inheritedOf,
  landLook,
  type CarriedLook,
  type LandedLook,
} from "@t3tools/shared/design/carry";
import { PARTS_FOLDER, THEME_FILE } from "@t3tools/shared/design/format";
import type { NodeId } from "@t3tools/shared/design/model";

import type { DesignSession, FileChange } from "../designSession";

/** How the canvas's clipboard names a copy's look: `CarriedLook` as JSON. */
export const LOOK_TYPE = "application/x-design-look";

const classesOf = (session: DesignSession, screen: string, node: NodeId): string[] =>
  (session.tree(screen)?.nodes.get(node)?.attributes.get("class") ?? "")
    .split(/\s+/u)
    .filter((one) => one !== "");

/** The class lists of the elements around `node`, from `from` up to the page's root. */
const aroundOf = (session: DesignSession, screen: string, from: NodeId | null): string[][] => {
  const tree = session.tree(screen);
  const around: string[][] = [];
  for (let at = from; at !== null && tree !== null; at = tree.nodes.get(at)?.parent ?? null)
    around.push(classesOf(session, screen, at));
  return around;
};

const partsOf = (session: DesignSession) =>
  new Map(
    [...session.files].flatMap(([file, text]) =>
      file.startsWith(PARTS_FOLDER) ? [[file, text.text] as const] : [],
    ),
  );
const themeOf = (session: DesignSession) => session.files.get(THEME_FILE)?.text ?? null;

/**
 * The look of what is copied, as `LOOK_TYPE` carries it: `node` the first copied element of
 * `screen`, whose surroundings it inherited from; null for whole screens, which bring their own.
 */
export function copiedLook(
  session: DesignSession,
  markup: string,
  from: { readonly screen: string; readonly node: NodeId } | null,
): string {
  const tree = from === null ? null : session.tree(from.screen);
  const look = carryLook({
    markup,
    theme: themeOf(session),
    parts: partsOf(session),
    defaults: TAILWIND_THEME,
    around:
      from === null || tree === null
        ? []
        : aroundOf(session, from.screen, tree.nodes.get(from.node)?.parent ?? null),
    own: from === null ? [] : classesOf(session, from.screen, from.node),
  });
  return JSON.stringify(look);
}

/** What `LOOK_TYPE` carried, or null when it is not that. */
export function readLook(words: string | undefined): CarriedLook | null {
  if (words === undefined) return null;
  try {
    const read = JSON.parse(words) as Partial<CarriedLook> | null;
    return read !== null &&
      Array.isArray(read.tokens) &&
      Array.isArray(read.fonts) &&
      Array.isArray(read.utilities) &&
      Array.isArray(read.parts) &&
      typeof read.inherited === "object" &&
      read.inherited !== null
      ? (read as CarriedLook)
      : null;
  } catch {
    return null;
  }
}

/**
 * The look landed in this design, pasted into `parent` of `screen` (what it inherits there); null
 * for whole screens, which inherit nothing here.
 */
export function landedLook(
  session: DesignSession,
  look: CarriedLook,
  into: { readonly screen: string; readonly parent: NodeId } | null,
): LandedLook {
  const theme = themeOf(session);
  return landLook(look, {
    theme,
    parts: partsOf(session),
    defaults: TAILWIND_THEME,
    inherited:
      into === null
        ? look.inherited
        : inheritedOf(aroundOf(session, into.screen, into.parent), [], theme),
  });
}

/**
 * The theme and components a landed look brings, as changes of one step with the paste: none where
 * the theme moved since it was landed on (`theme`, the text it was landed on).
 */
export function lookChanges(landed: LandedLook, theme: string | null): FileChange[] {
  return [
    ...(landed.theme === null
      ? []
      : [
          {
            file: THEME_FILE,
            apply: (current: string | null) => (current === theme ? landed.theme : undefined),
            refused: "The design's theme changed meanwhile, so the pasted look was not added.",
          },
        ]),
    ...landed.parts.map((part): FileChange => ({
      file: part.file,
      apply: (current) => (current === null ? part.text : undefined),
      refused: "A component of that name was made meanwhile, so the pasted one was not added.",
    })),
  ];
}
