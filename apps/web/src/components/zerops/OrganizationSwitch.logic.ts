/** Which key opens which organization, how the list of them is grouped and what a row says. Pure. */
import { needsElsewhere, type OtherWait, type OtherWaits } from "@t3tools/client-runtime/data";
import { listWords } from "@t3tools/shared/listWords";

/**
 * The digit a chord asks for: Control on a Mac, Control with Shift elsewhere, where Control alone
 * belongs to the browser's tabs. Alt with a digit already opens that Mate of the menu.
 */
export function organizationDigit(
  event: Pick<KeyboardEvent, "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">,
  mac: boolean,
): number | null {
  const held = event.ctrlKey && !event.metaKey && !event.altKey && event.shiftKey === !mac;
  const digit = /^(?:Digit|Numpad)([1-9])$/u.exec(event.code)?.[1];
  return held && digit !== undefined ? Number(digit) : null;
}

/** The key of the organization at a place in the person's membership order; none past nine. */
export const organizationKey = (index: number, mac: boolean): string | null =>
  index < 0 || index > 8 ? null : `${mac ? "⌃" : "Ctrl ⇧"}${String(index + 1)}`;

/** The same key as `aria-keyshortcuts` spells it. */
export const organizationAriaKey = (index: number, mac: boolean): string | undefined =>
  organizationKey(index, mac) === null
    ? undefined
    : `Control+${mac ? "" : "Shift+"}${String(index + 1)}`;

/** From this many on the list has a search field and groups. */
export const ORGANIZATIONS_SEARCHED_FROM = 9;
const LAST_USED = 4;

interface Listed {
  readonly id: string;
  readonly membershipId: string;
  readonly name: string;
}

export interface OrganizationGroup<T extends Listed> {
  readonly label: string | null;
  readonly rows: ReadonlyArray<T>;
}

/** A short list keeps the membership order, whose places are the keys. */
export function organizationGroups<T extends Listed>(
  organizations: ReadonlyArray<T>,
  /** Memberships last opened, newest first. */
  opened: ReadonlyArray<string>,
  /** How much waits for the person in the others, by organization: a long list starts with these. */
  waits: OtherWaits,
  words: string,
): ReadonlyArray<OrganizationGroup<T>> {
  if (organizations.length < ORGANIZATIONS_SEARCHED_FROM)
    return [{ label: null, rows: organizations }];
  const sought = words.trim().toLocaleLowerCase();
  if (sought !== "") {
    const rows = organizations.filter(({ name }) => name.toLocaleLowerCase().includes(sought));
    return rows.length === 0 ? [] : [{ label: null, rows }];
  }
  const needing = organizations.filter(({ id }) => needsElsewhere(waits[id]));
  const used = opened
    .flatMap((id) => organizations.filter(({ membershipId }) => membershipId === id))
    .filter((entry) => !needing.includes(entry))
    .slice(0, LAST_USED);
  const others = organizations
    .filter((entry) => !used.includes(entry) && !needing.includes(entry))
    .toSorted((left, right) => left.name.localeCompare(right.name));
  return [
    { label: "Need you", rows: needing },
    { label: "Last used", rows: used },
    { label: needing.length + used.length === 0 ? null : "All others", rows: others },
  ].filter(({ rows }) => rows.length > 0);
}

/** Where else something needs the person, for a screen reader; null where nothing does: no dot. */
export function neededElsewhereWords(
  organizations: ReadonlyArray<Pick<Listed, "id" | "name">>,
  waits: OtherWaits,
): string | null {
  const names = organizations.flatMap(({ id, name }) => (needsElsewhere(waits[id]) ? [name] : []));
  if (names.length === 0) return null;
  return `Something needs you in ${
    names.length > 2 ? `${String(names.length)} other organizations` : listWords(names)
  }`;
}

/** What the open list has said of each organization: whether something waited there. */
export type SaidSinceOpen = Readonly<Record<string, boolean>>;

/** The list's memory after HQ's answer; the same object where the answer adds nothing. */
export function rememberSaid(said: SaidSinceOpen, waits: OtherWaits): SaidSinceOpen {
  const news = Object.entries(waits).filter(
    ([id, wait]) => !(id in said) || (said[id] === false && needsElsewhere(wait)),
  );
  if (news.length === 0) return said;
  return { ...said, ...Object.fromEntries(news.map(([id, wait]) => [id, needsElsewhere(wait)])) };
}

export type OrganizationWord =
  | { readonly kind: "needs"; readonly count: number }
  | { readonly kind: "quiet"; readonly words: string }
  /** The person's access there ended while the list stood open. */
  | { readonly kind: "lost" };

/** What another organization's row says beside its name; null for one Mate was never used in. */
export function organizationWord(
  wait: OtherWait | undefined,
  /** As `rememberSaid` kept it: something waited there, nothing did, or it was not listed. */
  before: boolean | undefined,
  /** HQ has named them all: while it has not, a missing one is not a lost one. */
  whole: boolean,
): OrganizationWord | null {
  if (wait === undefined) return whole && before !== undefined ? { kind: "lost" } : null;
  if (wait.muted) return { kind: "quiet", words: "Muted" };
  if (wait.count === "unknown") return { kind: "quiet", words: "Not known yet" };
  if (wait.count > 0) return { kind: "needs", count: wait.count };
  return before === true ? { kind: "quiet", words: "Nothing now" } : null;
}
