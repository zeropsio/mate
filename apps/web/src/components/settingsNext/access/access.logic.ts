import type { ProjectAccessRead } from "@t3tools/client-runtime/data/projections/project";
import {
  BADGE_WORDS,
  type AccessCandidate,
  type ChipLevel,
  type PersonFace,
  type ProjectPerson,
} from "@t3tools/client-runtime/zerops/projectPeople";

/**
 * The press key of one change on one place: a person's chip there (their membership id), or
 * `ADD_TROUBLE` for people added to it. Its saving and its trouble are kept by it.
 */
export const placeKey = (projectId: string, key: string) => `${projectId}:${key}`;

type People = Extract<ProjectAccessRead["people"], { readonly kind: "ready" }>;

/** What one person has on one place of the project. */
export interface PlaceReach {
  readonly projectId: string;
  readonly label: string;
  /** Their chip there; `null` where they reach none of it, `undefined` where it is not read. */
  readonly person: ProjectPerson | null | undefined;
  /** Them as someone access can be added for there, where they reach none of it. */
  readonly candidate: AccessCandidate | undefined;
}

/** Who a person on the access page is: a member, joined or invited. */
export type AccessFace = PersonFace & { readonly pending: boolean };

/** A person once on the access page, with what they reach on each place. */
export interface AccessEveryone {
  /** Their membership id. */
  readonly key: string;
  readonly face: AccessFace;
  /** Their first place's chip; `null` for a member who reaches none of the project. */
  readonly person: ProjectPerson | null;
  readonly places: ReadonlyArray<PlaceReach>;
  /**
   * Where they reach less or more than the rest, in a few words ("Not Production", "Only Stage,
   * Mira", "Edit", "No access"); `null` where they reach what everybody does.
   */
  readonly note: string | null;
}

/** What a member who reaches none of the project's places is said to have. */
const NO_ACCESS = "No access";

/** Their levels on the places they see; a project hidden from them is not reached. */
const reachedOf = (places: ReadonlyArray<PlaceReach>) =>
  places.flatMap(({ person, label }) =>
    person === null || person === undefined || person.level === "hidden"
      ? []
      : [{ label, level: person.level }],
  );

const LEVEL_ORDER: ReadonlyArray<ChipLevel> = ["full", "basic", "read", "hidden"];

/** The level most people have on most places: what a chip need not say. */
function usualLevel(rows: ReadonlyArray<ReadonlyArray<PlaceReach>>): ChipLevel | undefined {
  const counts = new Map<ChipLevel, number>();
  for (const places of rows)
    for (const { level } of reachedOf(places)) counts.set(level, (counts.get(level) ?? 0) + 1);
  return [...counts.entries()].toSorted(
    ([a, countA], [b, countB]) =>
      countB - countA || LEVEL_ORDER.indexOf(a) - LEVEL_ORDER.indexOf(b),
  )[0]?.[0];
}

/** What a set of places is called when they are counted. */
function placesWord(places: People["places"]): string {
  const mates = places.some(({ kind }) => kind === "mate");
  const others = places.some(({ kind }) => kind !== "mate");
  return mates && others ? "places and Mates" : mates ? "Mates" : "places";
}

/** Which places a person reaches, where it is not all of them. */
function reachWords(
  reached: ReadonlyArray<string>,
  readable: People["places"],
): string | undefined {
  if (reached.length === readable.length) return undefined;
  const missing = readable
    .filter(({ label }) => !reached.includes(label))
    .map(({ label }) => label);
  if (missing.length <= 2 && reached.length > missing.length) return `Not ${missing.join(", ")}`;
  if (reached.length <= 2) return `Only ${reached.join(", ")}`;
  return `${String(reached.length)} of ${String(readable.length)} ${placesWord(readable)}`;
}

/** Their level where it is not the usual one: alone where it holds everywhere they reach. */
function levelWords(
  reached: ReadonlyArray<{ readonly label: string; readonly level: ChipLevel }>,
  usual: ChipLevel | undefined,
): string | undefined {
  const levels = [...new Set(reached.map(({ level }) => level))];
  const [only] = levels;
  if (levels.length === 1 && only !== undefined)
    return only === usual ? undefined : BADGE_WORDS[only];
  const odd = reached.filter(({ level }) => level !== usual);
  if (odd.length === 0) return undefined;
  return LEVEL_ORDER.flatMap((level) => {
    const on = odd.filter((one) => one.level === level).map(({ label }) => label);
    return on.length === 0 ? [] : [`${BADGE_WORDS[level]} on ${on.join(", ")}`];
  }).join(" · ");
}

/**
 * Everybody who reaches one of the project's places, each once: who they are, what they have on each
 * place, and where that differs from the rest. The reader first, then everyone joined by name,
 * then invitations; then the members who reach none of it, each once (`person` `null`), whom
 * access can be given.
 */
export function accessEveryone(people: People): ReadonlyArray<AccessEveryone> {
  const byKey = new Map<string, ProjectPerson>();
  for (const { view } of people.places)
    if (view.kind === "people")
      for (const person of view.people) if (!byKey.has(person.key)) byKey.set(person.key, person);
  const readable = people.places.filter(({ view }) => view.kind === "people");
  const placesOf = (key: string): ReadonlyArray<PlaceReach> =>
    people.places.map(({ projectId, label, view }) => ({
      projectId,
      label,
      person:
        view.kind === "people"
          ? (view.people.find((person) => person.key === key) ?? null)
          : undefined,
      candidate:
        view.kind === "people"
          ? view.candidates.find((candidate) => candidate.clientUserId === key)
          : undefined,
    }));
  const rows = [...byKey.values()].map((person) => ({ person, places: placesOf(person.key) }));
  const usual = usualLevel(rows.map(({ places }) => places));
  const outside = new Map<string, AccessCandidate>();
  for (const { view } of people.places)
    if (view.kind === "people")
      for (const candidate of view.candidates)
        if (!byKey.has(candidate.clientUserId) && !outside.has(candidate.clientUserId))
          outside.set(candidate.clientUserId, candidate);
  const inside = rows
    .map(({ person, places }): AccessEveryone => {
      const reached = reachedOf(places);
      const note = [
        levelWords(reached, usual),
        reachWords(
          reached.map(({ label }) => label),
          readable,
        ),
      ].filter((part) => part !== undefined);
      return {
        key: person.key,
        face: person,
        person,
        places,
        note: note.length === 0 ? null : note.join(" · "),
      };
    })
    .toSorted(
      (a, b) =>
        Number(b.person?.you === true) - Number(a.person?.you === true) ||
        Number(a.face.pending) - Number(b.face.pending) ||
        a.face.name.localeCompare(b.face.name),
    );
  const others = [...outside.values()]
    .toSorted((a, b) => a.name.localeCompare(b.name))
    .map((candidate): AccessEveryone => ({
      key: candidate.clientUserId,
      face: candidate,
      person: null,
      places: placesOf(candidate.clientUserId),
      note: NO_ACCESS,
    }));
  return [...inside, ...others];
}

/** Whether a person matches what was typed in the find field: their name or e-mail, any case. */
export const findsPerson = (person: PersonFace, query: string) => {
  const needle = query.trim().toLocaleLowerCase();
  return (
    needle === "" ||
    person.name.toLocaleLowerCase().includes(needle) ||
    (person.email?.toLocaleLowerCase().includes(needle) ?? false)
  );
};

/** From this many people the page offers a find field over them. */
export const FIND_FROM = 12;
