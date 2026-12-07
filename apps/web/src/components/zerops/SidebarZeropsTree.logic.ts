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
