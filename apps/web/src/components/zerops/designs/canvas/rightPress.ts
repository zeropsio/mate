/**
 * What the menu a right press opens offers, by what is selected (`CanvasMenus`): the thing's own
 * act and the things everybody knows on top, the ways of joining shapes beside them, everything
 * else under More.
 */
import type { DesignSession } from "../designSession";
import { actById, type CanvasAct, type CanvasActHost } from "./canvasActs";

/** The acts under a right press, in sections: the first few stand on top, the rest under More. */
const CONTEXT_SECTIONS: ReadonlyArray<ReadonlyArray<string>> = [
  ["edit-words", "words-everywhere"],
  ["duplicate", "delete"],
  ["rename", "hide", "lock"],
  ["group", "ungroup", "frame-selection", "make-component", "combine-variants", "flex-layout"],
  ["reset-inner", "reset-instance"],
  ["mask-make", "mask-release"],
  ["front", "forward", "backward", "back", "place-freely"],
  ["flip-x", "flip-y"],
  ["picture-picture", "picture-drawing", "picture-another", "picture-cutout"],
  ["picture-crop", "picture-shapes", "picture-photo"],
  ["library-take-in"],
  ["zoom-selection", "ask"],
];
/**
 * What a right press offers first: the thing's own act (a photo's editor, a text's words), then
 * the things everybody knows; everything else waits under More. Of these, those the selection
 * allows, in this order. Combining stands among them: it is offered only where several components
 * are chosen, and then it is what they were chosen for.
 */
const FIRST_ACTS: ReadonlyArray<string> = [
  "picture-photo",
  "edit-words",
  "words-everywhere",
  "duplicate",
  "delete",
  "rename",
  "group",
  "combine-variants",
  "play",
  "ask",
];
const FIRST_COUNT = 5;
/** Joining shapes, on top whenever the selection can be joined or is a joined shape. */
const JOIN_ACTS: ReadonlyArray<string> = [
  "join-unite",
  "join-subtract",
  "join-intersect",
  "join-exclude",
  "flatten",
  "separate",
];

const SCREEN_SECTIONS: ReadonlyArray<ReadonlyArray<string>> = [
  ["duplicate", "rename", "delete"],
  ["combine-variants"],
  ["align-left", "align-center", "align-right", "align-top", "align-middle", "align-bottom"],
  ["distribute-x", "distribute-y", "tidy"],
  ["play", "present"],
  ["open-file", "copy-link"],
  ["zoom-selection", "ask"],
];

const NOTHING_SECTIONS: ReadonlyArray<ReadonlyArray<string>> = [
  ["new-screen", "new-page", "design-duplicate"],
  ["zoom-fit", "tidy", "layers"],
];

/** The acts of `ids` offered here that can act on the selection now. */
const offeredOf = (ids: ReadonlyArray<string>, host: CanvasActHost, session: DesignSession) =>
  ids.flatMap((id) => {
    const act = actById(id);
    return act && (act.offered?.(host, session) ?? true) && act.can(session) ? [act] : [];
  });

export interface RightPressActs {
  /** On top, in this order. */
  readonly first: ReadonlyArray<CanvasAct>;
  /** The ways of joining shapes, on top in a row of their own. */
  readonly joins: ReadonlyArray<CanvasAct>;
  /** The rest, in sections: under More, or in the open where nothing stands first. */
  readonly more: ReadonlyArray<ReadonlyArray<CanvasAct>>;
}

export function rightPressActs(session: DesignSession, host: CanvasActHost): RightPressActs {
  const sections = (
    session.selection.kind === "screens"
      ? SCREEN_SECTIONS
      : session.selection.kind === "nodes"
        ? CONTEXT_SECTIONS
        : NOTHING_SECTIONS
  )
    .map((ids) => offeredOf(ids, host, session))
    .filter((acts) => acts.length > 0);
  const offered = new Set(sections.flat().map((act) => act.id));
  const first = FIRST_ACTS.filter((id) => offered.has(id))
    .slice(0, FIRST_COUNT)
    .map((id) => actById(id)!);
  const firstIds = new Set(first.map((act) => act.id));
  const more = sections
    .map((acts) => acts.filter((act) => !firstIds.has(act.id)))
    .filter((acts) => acts.length > 0);
  // Shapes taken together, or a joined shape: the ways of joining stand on top, in a row of
  // their own, as Flatten and Separate do for a joined shape.
  return { first, joins: offeredOf(JOIN_ACTS, host, session), more };
}
