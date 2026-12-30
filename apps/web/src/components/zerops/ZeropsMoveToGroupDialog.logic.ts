/**
 * Moving a project into a group, or out of one — the decision without React.
 *
 * The answer is where HQ is asked to place the project: an application that exists, a new one
 * by its name (HQ makes it, and names its id), or none — which leaves the project ungrouped. Only
 * what HQ offers this person is drawn (`moveChoices`, from HQ's `moveTo` and `detach`): a choice HQ
 * would refuse is no choice.
 */

import { askedServiceName } from "@t3tools/client-runtime/zerops/mateServiceAsks";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import type {
  ProjectNameCheck,
  ProjectNameProblem,
  ProjectServices,
} from "@t3tools/client-runtime/data";
import { kindOfRole, type ZeropsEnvironmentRole } from "@t3tools/client-runtime/zerops";
import type { heldOf } from "@t3tools/client-runtime/zerops/hq";
import type { HqMoveRefusals, HqMoveTo, HqMoveServices } from "@t3tools/shared/hqOffers";

/** An application, as the person sees it. */
interface MoveApp {
  readonly id: string;
  readonly name: string;
}

/** An application the project may go into, as the roles it may take there. */
interface MoveGroupChoice {
  readonly id: string;
  readonly name: string;
  readonly roles: ReadonlyArray<ZeropsEnvironmentRole>;
}

/** Where this person may place the project, as HQ offers it. */
export interface MoveChoices {
  readonly apps: ReadonlyArray<MoveGroupChoice>;
  /** The roles it may take in a new application; none where they may not make one. */
  readonly newApp: ReadonlyArray<ZeropsEnvironmentRole>;
  /** Whether it may leave its application. */
  readonly none: boolean;
  readonly refused?: ReadonlyArray<{
    readonly appId: string;
    readonly appName: string;
    readonly role: ZeropsEnvironmentRole;
    readonly reason: string;
  }>;
}

/** Where HQ places a project, as a move's start names it. */
export interface MovePlacement {
  readonly appId: string | null;
  readonly kind: Exclude<ReturnType<typeof heldOf>, "plain" | "none" | "unknown">;
}

/** The placement a move starts from; none for a project HQ has not read or does not move. */
export function movePlacementOf(
  appId: string | undefined,
  held: ReturnType<typeof heldOf>,
): MovePlacement | undefined {
  if (held === "unknown" || held === "plain") return undefined;
  return { appId: appId ?? null, kind: held === "none" ? "mate" : held };
}

/**
 * Whether a press must wait for navigation: HQ refused a start from `refused` as changed, and the
 * placement read now is still that one, so another start from it would be refused again.
 */
export function moveAwaitsPlacement(
  refused: MovePlacement | undefined,
  now: MovePlacement | undefined,
): boolean {
  if (refused === undefined) return false;
  return now === undefined || (now.appId === refused.appId && now.kind === refused.kind);
}

const MOVE_ROLES: ReadonlyArray<ZeropsEnvironmentRole> = ["dev", "stage", "prod"];

/**
 * Each application with the roles the project may take there, a new one's where the person may
 * make it, and whether it may leave — as HQ offers them: its `moveTo` (none while HQ has not said,
 * or does not answer) and its `detach`.
 */
export function moveChoices(input: {
  readonly moveTo: HqMoveTo | undefined;
  readonly refused?: HqMoveRefusals | undefined;
  /** Whether HQ offers it leaving its application (`detach`). */
  readonly detach: boolean;
  readonly apps: ReadonlyArray<MoveApp>;
}): MoveChoices {
  const rolesInto = (target: string) =>
    MOVE_ROLES.filter((role) => input.moveTo?.[target]?.includes(kindOfRole(role)) === true);
  return {
    apps: input.apps.flatMap((app) => {
      const roles = rolesInto(app.id);
      return roles.length === 0 ? [] : [{ id: app.id, name: app.name, roles }];
    }),
    newApp: rolesInto("new"),
    none: input.detach,
    ...(input.refused === undefined
      ? {}
      : {
          refused: [...input.apps, { id: "new", name: "New project" }].flatMap((app) =>
            MOVE_ROLES.flatMap((role) => {
              const reason = input.refused?.[app.id]?.[kindOfRole(role)];
              return reason === undefined
                ? []
                : [{ appId: app.id, appName: app.name, role, reason }];
            }),
          ),
        }),
  };
}

interface MoveForm {
  /** An existing group id, `"new"`, or `"none"`. */
  readonly target: string;
  readonly newGroupName: string;
  readonly role: ZeropsEnvironmentRole | "";
}

interface MoveFormErrors {
  /** Why a new project's name will not do: one too long or taken is said as it is typed. */
  readonly newGroupName?: ProjectNameProblem | { readonly kind: "empty" };
  readonly role?: string;
}

type MoveMembership =
  | { readonly kind: "none" }
  | { readonly kind: "group"; readonly appId: string; readonly role: ZeropsEnvironmentRole }
  | { readonly kind: "new"; readonly name: string; readonly role: ZeropsEnvironmentRole };

/** The roles the project may take at `target`: an application's, a new one's; none out of all. */
export function moveRolesFor(
  choices: MoveChoices,
  target: string,
): ReadonlyArray<ZeropsEnvironmentRole> {
  if (target === "new") return choices.newApp;
  return choices.apps.find((app) => app.id === target)?.roles ?? [];
}

/** `role` where the project may take it at `target`; else the first role it may take there. */
export function roleWithin(
  choices: MoveChoices,
  target: string,
  role: ZeropsEnvironmentRole | "" | undefined,
): ZeropsEnvironmentRole | "" {
  const roles = moveRolesFor(choices, target);
  return role !== undefined && role !== "" && roles.includes(role) ? role : (roles[0] ?? "");
}

/** What the form opens on: where the project is and as what, where that may be chosen; else the first choice. */
export function initialMoveForm(
  choices: MoveChoices,
  current: {
    readonly groupId: string | undefined;
    readonly role: ZeropsEnvironmentRole | undefined;
  },
): MoveForm {
  const targets = [
    ...choices.apps.map((app) => app.id),
    ...(choices.newApp.length > 0 ? ["new"] : []),
    ...(choices.none ? ["none"] : []),
  ];
  const target =
    current.groupId !== undefined && targets.includes(current.groupId)
      ? current.groupId
      : (targets[0] ?? "none");
  return { target, newGroupName: "", role: roleWithin(choices, target, current.role) };
}

export function validateMoveForm(
  form: MoveForm,
  /** What the organization's names say of a new project's (`projectNameCheck`). */
  checkName: (name: string) => ProjectNameCheck,
): MoveFormErrors {
  if (form.target === "none") return {};
  const name = form.target === "new" ? checkName(form.newGroupName) : undefined;
  return {
    ...(name === undefined || name.kind === "ok" ? {} : { newGroupName: name }),
    ...(form.role === "" ? { role: "Say what this environment is for." } : {}),
  };
}

export function resolveMoveMembership(
  form: MoveForm,
  errors: MoveFormErrors,
  choices?: MoveChoices,
): MoveMembership | undefined {
  if (errors.newGroupName !== undefined || errors.role !== undefined) return undefined;
  if (
    choices !== undefined &&
    (form.target === "none"
      ? !choices.none
      : form.role === "" || !moveRolesFor(choices, form.target).includes(form.role))
  )
    return undefined;
  if (form.target === "none" || form.role === "") return { kind: "none" };
  if (form.target === "new") {
    return { kind: "new", name: form.newGroupName.trim(), role: form.role };
  }
  return { kind: "group", appId: form.target, role: form.role };
}

/** Whether the choice leaves the project where it is and as what it is, so there is nothing to move. */
export function movesNothing(
  membership: MoveMembership,
  current: {
    readonly groupId: string | undefined;
    readonly role: ZeropsEnvironmentRole | undefined;
  },
): boolean {
  if (membership.kind === "none") return current.groupId === undefined;
  return (
    membership.kind === "group" &&
    membership.appId === current.groupId &&
    membership.role === (current.role ?? "dev")
  );
}

export function moveReview(
  membership: MoveMembership,
  destination: string | undefined,
  name: string,
  offers: HqMoveServices | undefined,
  live: ProjectServices,
) {
  const start = {
    to: {
      appId: membership.kind === "group" ? membership.appId : null,
      kind: membership.kind === "none" ? ("mate" as const) : kindOfRole(membership.role),
    },
    ...(membership.kind === "new" ? { newApp: { name: membership.name } } : {}),
  };
  const unchanged = { start, reading: false, line: undefined };
  if (
    offers === undefined ||
    membership.kind !== "group" ||
    start.to.kind !== "mate" ||
    destination === undefined
  )
    return unchanged;
  const required = offers[membership.appId];
  if (required?.length === 0) return unchanged;
  if (!required || !live.live || !live.services || live.unavailableReason) {
    return {
      start,
      reading: required !== undefined && live.unavailableReason === undefined,
      line: `If ${destination}'s merged code needs a service ${name}'s project doesn't have, ${name}'s owner will be asked.`,
    };
  }
  const present = new Set(live.services.map((service) => service.name));
  const missing = required.filter(({ hostname }) => !present.has(hostname));
  if (!missing.length) return unchanged;
  // HQ takes 50 with a move; the rest are asked for after it.
  const allowed = missing.slice(0, 50);
  const object = oneOrMany(allowed.length, "it", "them");
  return {
    start: {
      ...start,
      services: allowed.map(({ hostname, definition }) => ({ hostname, definition })),
    },
    reading: false,
    line: `${destination}'s merged code needs ${listWords(allowed.map(askedServiceName))}, which ${name}'s project doesn't have. Moving creates ${object} there, and Zerops bills for ${object}.`,
  };
}

export type MoveStart = ReturnType<typeof moveReview>["start"];
