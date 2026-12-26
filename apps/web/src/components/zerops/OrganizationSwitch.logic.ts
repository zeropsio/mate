/** Which key opens which organization, and how the list of them is grouped. Pure. */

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
  waits: Readonly<Record<string, number>>,
  words: string,
): ReadonlyArray<OrganizationGroup<T>> {
  if (organizations.length < ORGANIZATIONS_SEARCHED_FROM)
    return [{ label: null, rows: organizations }];
  const sought = words.trim().toLocaleLowerCase();
  if (sought !== "") {
    const rows = organizations.filter(({ name }) => name.toLocaleLowerCase().includes(sought));
    return rows.length === 0 ? [] : [{ label: null, rows }];
  }
  const needing = organizations.filter(({ id }) => (waits[id] ?? 0) > 0);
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
