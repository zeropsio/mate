/**
 * What the left menu's Mate rows decide on their own: how long a Mate has been
 * at it, what a key does on its row, and what its empty place offers.
 */
import type { MenuTreeState } from "@t3tools/client-runtime/data";
import type {
  mateEnvironmentsEmptyReason,
  ZeropsGroupPendingMember,
} from "@t3tools/client-runtime/zerops";

import type { AddMateDoor } from "../../zerops/addMateDoor";
import { creationEnds, newProjectComing, type NewProjectBirth } from "../../zerops/newProjectBirth";

/** What a key does on a Mate's row: j and k move, x stops it, e marks it read or unread. */
type SidebarMateKeyAction = "next" | "previous" | "stop" | "unread";

export function sidebarMateKey(input: {
  readonly key: string;
  readonly modified: boolean;
}): SidebarMateKeyAction | undefined {
  if (input.modified) return undefined;
  switch (input.key) {
    case "j":
      return "next";
    case "k":
      return "previous";
    case "x":
    case "X":
      return "stop";
    case "e":
    case "E":
      return "unread";
    default:
      return undefined;
  }
}

/** The marks a menu row offers: its Mate's settings, its project's page, both, or neither. */
export interface RowMarks {
  /** Its Mate's settings, under the project HQ lists it among. */
  readonly mateSettings: { readonly groupId: string; readonly mateKey: string } | undefined;
  /** Its project's page: the project's Settings, its Overview with the places' addresses first. */
  readonly projectPage: boolean;
}

/**
 * A menu row's marks (d_7e73bd10: a Mate's settings and its project's page, for a group and for
 * one Mate). A row that stands for its project — a group's head, a project with no Mate, or a
 * project's only Mate's row — offers the project's page. A Mate's row offers its Mate's settings
 * where HQ lists it among its project's Mates and the reader may open it, so a project's only
 * Mate's row offers both.
 */
export function rowMarks(input: {
  /** Its place among the project's Mates HQ lists. */
  readonly listed: { readonly groupId: string; readonly mateKey: string } | undefined;
  /** The reader may open the Mate: it is not being deleted, outside HQ or closed to them. */
  readonly mayOpen: boolean;
  /** The row stands for its project. */
  readonly projectsRow: boolean;
}): RowMarks {
  return {
    mateSettings: input.mayOpen ? input.listed : undefined,
    projectPage: input.projectsRow,
  };
}

/** How a row is pointed at: at rest, under the mouse, by the keyboard's focus, or on touch. */
export type RowPointer = "rest" | "hover" | "focus" | "touch";

/** The device a row is shown on: one whose pointer hovers (a mouse, a trackpad), or a touch screen. */
export type RowDevice = "mouse" | "touch";

/** What points at a row on its device: nothing, the pointer over it, or the keyboard's focus in it. */
export type RowGesture = "rest" | "hover" | "focus";

/**
 * Which pointer state a row is in: on a touch screen always touch, even while a keyboard beside it
 * moves the focus, since its controls already stand after the time; on a hovering pointer, what
 * points at it.
 */
export function rowPointer(device: RowDevice, gesture: RowGesture): RowPointer {
  return device === "touch" ? "touch" : gesture;
}

/**
 * What the end of a row's title line shows: its time at rest; its controls (its marks, and Stop
 * while it runs) in the time's place under the mouse or the keyboard's focus; on touch, where
 * nothing hovers, the time and the controls after it. A row without controls keeps its time.
 */
export function rowTitleEnd(
  controls: boolean,
  pointer: RowPointer,
): "time" | "controls" | "time-then-controls" {
  if (!controls) return "time";
  switch (pointer) {
    case "rest":
      return "time";
    case "hover":
    case "focus":
      return "controls";
    case "touch":
      return "time-then-controls";
  }
}

/**
 * What a project's places' tag stands before at the end of its row's title line, so nothing there
 * lies under it: the time alone at rest; the wider of the time and the controls (with the fade before
 * them) where the controls stand in the time's place; the time and all of the row's controls, Stop
 * and its marks, on touch, where they stand after it.
 */
export function rowTagsBefore(
  pointer: RowPointer,
): "time" | "wider-of-time-and-controls" | "time-and-controls" {
  switch (rowTitleEnd(true, pointer)) {
    case "time":
      return "time";
    case "controls":
      return "wider-of-time-and-controls";
    case "time-then-controls":
      return "time-and-controls";
  }
}

/** What the menu's empty place draws: "No Mate yet", and New project under it. */
export type MenuEmptyOffer =
  | { readonly kind: "nothing" }
  | { readonly kind: "line" }
  | { readonly kind: "new-project" }
  | { readonly kind: "new-project-off"; readonly why: string };

/**
 * What a whole list that draws no Mate offers: the organization's New project, by its door. With no
 * project at all the top row's + is the one thing to do, and where HQ refuses the organization the
 * menu's head already says its refusal: there it draws nothing.
 */
export function menuEmptyOffer(input: {
  readonly reason: NonNullable<ReturnType<typeof mateEnvironmentsEmptyReason>>;
  readonly state: MenuTreeState;
  readonly door: AddMateDoor;
}): MenuEmptyOffer {
  if (input.reason === "no-projects" || input.state !== "known") return { kind: "nothing" };
  switch (input.door.kind) {
    case "offered":
      return { kind: "new-project" };
    case "off":
      return { kind: "new-project-off", why: input.door.why };
    case "none":
    case "unknown":
      return { kind: "line" };
  }
}

export interface StoppedCreation {
  readonly birth: NewProjectBirth;
  readonly groupId: string;
  readonly member: ZeropsGroupPendingMember;
  readonly mayStartOver: boolean;
  readonly reason: string;
}

/** A local refusal that still has something for its maker to dismiss or start over. */
export function stoppedCreationsOf(
  births: ReadonlyArray<NewProjectBirth>,
  orgId: string | undefined,
): ReadonlyArray<StoppedCreation> {
  return births.flatMap((birth) => {
    if (birth.organizationId !== orgId || birth.appId === null) return [];
    const ends = creationEnds(birth);
    if (ends === null) return [];
    return [
      {
        birth,
        groupId: birth.appId,
        member: {
          projectId: birth.birthId,
          ...(birth.intent === null ? {} : { intent: birth.intent }),
          kind: "mate",
          name: birth.botName,
          startedAt: birth.startedAt,
          face: birth.face,
          failed: true,
        },
        mayStartOver: ends.startOver !== null,
        reason: newProjectComing(birth).line,
      },
    ];
  });
}
