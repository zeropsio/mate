/**
 * What the one button that opens a running copy's app (`OpenApp`) opens at once, and how its arrow
 * lists the rest. Pure, over the parts as `placeSites`, `changeCardLinks` and a turn's report order
 * them: the front door is the first part, by position.
 */
import type { ChangePart } from "@t3tools/client-runtime/zerops/changeSites";

/** A part as the button reads it: a change's says whether the change changed it, a turn's that it is its Mate's main's. */
export type AppPart = ChangePart & {
  readonly changed?: boolean | undefined;
  readonly main?: true | undefined;
};

/** A stopped part, with nothing to open that would wake it: a press starts it. */
export type StartablePart = AppPart & Required<Pick<ChangePart, "start">>;

export const startable = (part: AppPart): part is StartablePart =>
  part.start !== undefined && part.address === undefined;

/**
 * The part Open opens: the front door, whatever it does now, since what stands there must not
 * change as a build ends. Only one that has nothing to say or open (a worker, a part with no public
 * address) gives way to the next.
 */
export const frontApp = (parts: ReadonlyArray<AppPart>): AppPart | undefined =>
  parts.find(
    (part) =>
      part.address !== undefined ||
      part.start !== undefined ||
      part.mark === "busy" ||
      part.mark === "failed",
  ) ?? parts[0];

/** What a group of the arrow's list is under; none where the list is one group. */
export type AppGroupHead = "changed" | "beside" | "main" | undefined;

export interface AppGroup {
  readonly head: AppGroupHead;
  readonly parts: ReadonlyArray<AppPart>;
}

/**
 * The arrow's list: every part, none left out or counted. A change's are those it changed, then
 * what runs beside them unchanged; a turn's its own, then its Mate's main's.
 */
export function appGroups(parts: ReadonlyArray<AppPart>): ReadonlyArray<AppGroup> {
  const main = parts.filter((part) => part.main === true);
  const own = parts.filter((part) => part.main !== true);
  const beside = own.filter(({ changed }) => changed === false);
  const mine = own.filter(({ changed }) => changed !== false);
  const split = mine.length > 0 && beside.length > 0;
  const groups: ReadonlyArray<AppGroup> = [
    { head: split ? "changed" : undefined, parts: mine },
    { head: split ? "beside" : undefined, parts: beside },
    { head: "main", parts: main },
  ];
  return groups.filter((group) => group.parts.length > 0);
}

/** From how many parts on the arrow's list is searched by name. */
export const SEARCHED_FROM = 9;

/** The parts whose name, or an address of theirs, holds what was typed. */
export function findApps(parts: ReadonlyArray<AppPart>, typed: string): ReadonlyArray<AppPart> {
  const find = typed.trim().toLowerCase();
  if (find === "") return parts;
  return parts.filter(
    (part) =>
      part.name.toLowerCase().includes(find) ||
      addressesOf(part).some(({ host }) => host.toLowerCase().includes(find)),
  );
}

/** Every address a part answers at, the one it opens first; none while it has nothing to open. */
export const addressesOf = (
  part: ChangePart,
): ReadonlyArray<{ readonly url: string; readonly host: string }> =>
  part.address === undefined ? [] : (part.addresses?.all ?? [part.address]);
