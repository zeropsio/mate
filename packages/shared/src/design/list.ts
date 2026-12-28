/**
 * The design list told by its changes (`subscribeDesignList`): the server says what changed from
 * the list it told last (`listChanges`), the client applies it to the list it holds
 * (`withListEvent`). Both read the same `DesignListEvent`.
 */
import type { DesignList, DesignListEvent, DesignSummary } from "@t3tools/contracts";

/** Two plain values (what JSON carries) the same by value. */
const sameValue = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every(
    (key) =>
      Object.hasOwn(b, key) &&
      sameValue((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
  );
};

/** A list field's value as a change says it: `null` where it went. */
const fieldChange = <A>(before: A | undefined, after: A | undefined) =>
  sameValue(before, after) ? undefined : (after ?? null);

/**
 * What changed from `before` to `after`: the summaries that differ, by path, and the paths gone,
 * with each of the list's own fields that changed; null where nothing did.
 */
export const listChanges = (
  before: DesignList,
  after: DesignList,
): Extract<DesignListEvent, { readonly _tag: "changed" }> | null => {
  const was = new Map(before.designs.map((design) => [design.path, design]));
  const now = new Set(after.designs.map(({ path }) => path));
  const designs = after.designs.filter((design) => !sameValue(was.get(design.path), design));
  const gone = before.designs.flatMap(({ path }) => (now.has(path) ? [] : [path]));
  const home = fieldChange(before.home, after.home);
  const pages = fieldChange(before.pages, after.pages);
  const whole = fieldChange(before.whole, after.whole);
  const guide = before.guide === after.guide ? undefined : after.guide;
  if (
    designs.length === 0 &&
    gone.length === 0 &&
    home === undefined &&
    pages === undefined &&
    whole === undefined &&
    guide === undefined
  )
    return null;
  return {
    _tag: "changed",
    designs,
    gone,
    ...(home === undefined ? {} : { home }),
    ...(guide === undefined ? {} : { guide }),
    ...(pages === undefined ? {} : { pages }),
    ...(whole === undefined ? {} : { whole }),
  };
};

const byPath = (a: DesignSummary, b: DesignSummary) => a.path.localeCompare(b.path);

/** A list field as a change leaves it: unchanged where absent, gone where null. */
const fieldAfter = <A>(held: A | undefined, told: A | null | undefined): A | undefined =>
  told === undefined ? held : (told ?? undefined);

/**
 * The list `event` leaves: a whole list stands as told; a change applies to the list held, the
 * summaries by path, in the path order the server keeps. A change before any whole list is no
 * list (null): the subscription is read again from its start.
 */
export const withListEvent = (
  list: DesignList | null,
  event: DesignListEvent,
): DesignList | null => {
  if (event._tag === "list") return event.list;
  if (list === null) return null;
  const gone = new Set(event.gone);
  const changed = new Map(event.designs.map((design) => [design.path, design]));
  const designs = [
    ...list.designs.flatMap((design) =>
      gone.has(design.path) || changed.has(design.path) ? [] : [design],
    ),
    ...changed.values(),
  ].toSorted(byPath);
  const home = fieldAfter(list.home, event.home);
  const pages = fieldAfter(list.pages, event.pages);
  const whole = fieldAfter(list.whole, event.whole);
  return {
    designs,
    guide: event.guide ?? list.guide,
    ...(home === undefined ? {} : { home }),
    ...(pages === undefined ? {} : { pages }),
    ...(whole === undefined ? {} : { whole }),
  };
};
