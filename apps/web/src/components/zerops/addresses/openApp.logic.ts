/**
 * What the one button that opens a running copy's app (`OpenApp`) lists, and in which order. Pure,
 * over the parts as `placeSites`, `changeCardLinks` and a turn's report give them. It picks none of
 * them for the person: which app is wanted changes with what they are doing.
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
 * The apps a list holds: what opens, what will once it is up or started, and what did not build. A
 * worker or a database that only runs is none of them. By name, so an app stands in the same place
 * in every copy of its project.
 */
export const listedApps = <Part extends AppPart>(parts: ReadonlyArray<Part>): ReadonlyArray<Part> =>
  parts
    .filter(
      ({ address, start, mark }) =>
        address !== undefined || start !== undefined || mark === "busy" || mark === "failed",
    )
    .toSorted((left, right) => left.name.localeCompare(right.name, "en", { numeric: true }));

/** What a group of the list is under; none where the list is one group. */
export type AppGroupHead = "changed" | "beside" | "main" | undefined;

export interface AppGroup {
  readonly head: AppGroupHead;
  readonly parts: ReadonlyArray<AppPart>;
}

/**
 * The list's groups: a change's are those it changed, then what runs beside them unchanged; a
 * turn's its own, then its Mate's main's.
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

/** From how many apps on the list is searched by name. */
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

/** Every address a part answers at, its own domain first; none while it has nothing to open. */
export const addressesOf = (
  part: ChangePart,
): ReadonlyArray<{ readonly url: string; readonly host: string }> =>
  part.address === undefined ? [] : (part.addresses?.all ?? [part.address]);
