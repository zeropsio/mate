import { levelOf, type ChipLevel } from "@t3tools/client-runtime/zerops/projectPeople";
import type { ProjectPeopleView } from "@t3tools/client-runtime/zerops/projectPeople";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";

/** What a creation's dialog said of who opens the project, as its maker pressed. */
export interface AccessShown {
  /** The project's name as its maker knows it. */
  readonly name: string;
  /** The maker's membership: HQ makes them its owner, which is no news to them. */
  readonly maker: string;
  /** Each person drawn, by membership, at the level drawn; empty while they were still read. */
  readonly levels: Readonly<Record<string, ChipLevel>>;
}

/** How many a notice names before it counts the rest: a press before anyone was read names all. */
const FEW = 3;
const RANK: Readonly<Record<ChipLevel, number>> = { hidden: 0, read: 1, basic: 2, full: 3 };
const LEVEL_WORDS: Readonly<Record<ChipLevel, string>> = {
  hidden: "no access",
  read: "Read",
  basic: "Edit",
  full: "Full",
};

export const levelsShown = (view: ProjectPeopleView): AccessShown["levels"] =>
  view.kind === "people"
    ? Object.fromEntries(view.people.map((person) => [person.key, person.level]))
    : {};

/**
 * Whom HQ gave more on a new project than its maker was shown, in one sentence; `null` where it
 * gave nobody more. HQ reads who reaches the app as the creation starts: somebody may have joined
 * it since the dialog read them, or the press left before they were read.
 */
export function givenBeyond(
  shown: AccessShown,
  given: ReadonlyArray<{ readonly clientUserId: string; readonly roleCode: string }>,
  nameOf: (clientUserId: string) => string | undefined,
): string | null {
  const more = given.flatMap(({ clientUserId, roleCode }) => {
    const level = levelOf(roleCode) ?? "hidden";
    return clientUserId !== shown.maker &&
      RANK[level] > RANK[shown.levels[clientUserId] ?? "hidden"]
      ? [{ name: nameOf(clientUserId), level: LEVEL_WORDS[level] }]
      : [];
  });
  // Somebody with no name here is counted, never named "Someone" beside another "Someone".
  const known = more.flatMap(({ name, level }) =>
    name === undefined ? [] : [`${name} (${level})`],
  );
  const few = more.length > FEW + 1 ? known.slice(0, FEW) : known;
  const rest = more.length - few.length;
  const counted =
    few.length > 0
      ? `${rest} more`
      : oneOrMany(rest, `Someone (${more[0]?.level})`, `${rest} people`);
  const named = rest === 0 ? few : [...few, counted];
  return more.length === 0
    ? null
    : `${listWords(named)} ${oneOrMany(more.length, "also has", "also have")} access to ${shown.name}`;
}
