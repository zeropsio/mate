/**
 * The words of HQ's card on the projects page (`ZeropsHqCard.tsx`), from reads already made: HQ's
 * standing, the Core it runs and how its parts stand (`hqStandingAtom`, off HQ's stream, never
 * polled), the structure and the Mates' presence the same stream keeps.
 */
import { formatDayShort } from "@t3tools/shared/usageFormat";
import { countWords } from "@t3tools/shared/listWords";
import type { HqKeys, HqParts, HqStructure } from "@t3tools/client-runtime/zerops/hq";
import type { UnavailableReason } from "@t3tools/client-runtime/data";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";

import type { HqStanding } from "~/zerops/accountHq";

const IDENTITY = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})\d{2}Z\.([0-9a-f]{12})$/u;

/**
 * HQ's build as its details name it: its commit's time and its digest, or the name it carries.
 * People read "version" everywhere else; the digest is only for the details.
 */
function coreLabel(build: string): string {
  if (build === "") return "unnamed";
  const match = IDENTITY.exec(build);
  if (match === null) return build;
  const [, year, month, day, hour, minute, digest] = match;
  return `${year}-${month}-${day} ${hour}:${minute} UTC · ${digest}`;
}

/** HQ's build in a few words, for a line with others: its commit's day, or its name. */
function coreDayLabel(build: string): string | null {
  if (build === "") return null;
  const match = IDENTITY.exec(build);
  if (match === null) return `Version ${build}`;
  const [, year, month, day] = match;
  return `Version of ${formatDayShort(`${year}-${month}-${day}`)}`;
}

export interface HqCardInput {
  /** An owner or an admin of the organization: who keeps HQ running. */
  readonly admin: boolean;
  readonly standing: HqStanding;
  /** The structure HQ's stream last told; `null` while nothing is known. */
  readonly structure:
    | (Pick<HqStructure, "ungrouped"> & {
        readonly apps: ReadonlyArray<Pick<HqStructure["apps"][number], "id" | "name" | "projects">>;
      })
    | null;
  /** How many of the Mates the viewer observes are online; `undefined` while not live. */
  readonly online: number | undefined;
}

export interface HqCardView {
  /** HQ's state as one `StatusDot`; `null` before its health is first read. */
  readonly state: {
    readonly kind: "healthy" | "degraded" | "down";
    readonly tone: ServiceStatusToneId;
    readonly word: string;
  } | null;
  /** Whether the card opens to HQ's Core: an admin's, once HQ was read. */
  readonly opens: boolean;
  /** "2 projects · 3 Mates · 2 online"; `null` while nothing is known of HQ's structure. */
  readonly counts: string | null;
  /** The Core HQ runs by its day, for the header line: an admin's, while HQ serves. */
  readonly coreDay: string | null;
  /** The Core HQ runs, to an admin while HQ serves. */
  readonly core: string | null;
  /** What is wrong, a line each: an admin's to act on, so nobody else's to read. */
  readonly troubles: ReadonlyArray<string>;
  /**
   * The card's one press: *Sign in again* where HQ refused the person's sign-in, the stored one
   * signed out for a fresh one; `null` where signing in again changes nothing.
   */
  readonly press: "sign-in-again" | null;
}

/** HQ refusing this person, by why (`HqStanding`): a reload, say, is no sign-in matter. */
const REFUSED_WORDS: Readonly<Record<UnavailableReason, string>> = {
  "expired-session": "Refused your sign-in",
  forbidden: "Refused your access",
  refused: "Not read",
};

/**
 * Where HQ's key for deploy tokens stands, where that is wrong: HQ refuses every stage or
 * production deploy whose token it cannot open (`mate-hq spec/protocol.md` § Structure, lifecycle, deploys,
 * recipes and Mate observation).
 */
const KEYS_TROUBLES: Readonly<Partial<Record<HqKeys, string>>> = {
  no_secret: "There is no key for the deploy tokens, so stages and production can't be deployed.",
  bad_secret:
    "The key for the deploy tokens is broken, so stages and production can't be deployed.",
  other_secret:
    "Some deploy tokens are sealed under another key, so nothing can be deployed with them.",
};

/** What HQ's own health says is wrong with its parts. */
function partsTroubles(parts: HqParts): ReadonlyArray<string> {
  const keys = parts.keys === undefined ? undefined : KEYS_TROUBLES[parts.keys];
  return [
    ...(parts.db === "down" ? ["Mate's database isn't answering."] : []),
    // HQ's repositories wait for their boxes: no push, no Draft's code, no release reads them yet.
    ...(parts.git === "opening"
      ? ["The repositories are still opening, so code can't be pushed or read yet."]
      : []),
    ...(keys === undefined ? [] : [keys]),
  ];
}

/**
 * What HQ holds, as far as the viewer sees it: its projects, their Mates and those in no project,
 * and how many of them are online while that is live.
 */
function holdings(
  structure:
    | (Pick<HqStructure, "ungrouped"> & {
        readonly apps: ReadonlyArray<Pick<HqStructure["apps"][number], "id" | "name" | "projects">>;
      })
    | null,
  online: number | undefined,
): string | null {
  if (structure === null) return null;
  const unknown = structure.apps.some((app) =>
    app.projects.some((project) => project.mate === undefined),
  );
  const mates =
    structure.ungrouped.length +
    structure.apps.reduce(
      (sum, app) => sum + app.projects.filter((project) => project.mate != null).length,
      0,
    );
  return [
    countWords(structure.apps.length, "project", "projects"),
    unknown ? "Mates unknown" : countWords(mates, "Mate", "Mates"),
    ...(online === undefined ? [] : [`${String(online)} online`]),
  ].join(" · ");
}

/**
 * HQ's state in one dot and word: an admin's weighs `troubles`; anybody else's says whether HQ
 * serves, and never reads as degraded.
 */
function headline(input: HqCardInput, troubles: ReadonlyArray<string>): HqCardView["state"] {
  const { standing } = input;
  switch (standing.kind) {
    case "unknown":
      return null;
    case "refused":
      return { kind: "down", tone: "failed", word: REFUSED_WORDS[standing.reason] };
    case "healthy":
      // Running, the glossary's word for healthy, to everybody (design system copy glossary).
      if (!input.admin) return { kind: "healthy", tone: "ok", word: "Running" };
      return troubles.length === 0
        ? { kind: "healthy", tone: "ok", word: "Running" }
        : { kind: "degraded", tone: "attention", word: "Needs attention" };
  }
}

export function hqCardView(input: HqCardInput): HqCardView {
  const { admin, standing } = input;
  const serving = admin && standing.kind === "healthy";
  // The Core it runs, once HQ's stream or its health has named it.
  const build = serving ? standing.build : undefined;
  const troubles =
    admin && standing.kind === "healthy" && standing.parts !== undefined
      ? partsTroubles(standing.parts)
      : [];
  return {
    state: headline(input, troubles),
    opens: admin && standing.kind !== "unknown",
    counts: holdings(input.structure, input.online),
    coreDay: build === undefined ? null : coreDayLabel(build),
    core: build === undefined ? null : coreLabel(build),
    troubles,
    press:
      standing.kind === "refused" && standing.reason === "expired-session" ? "sign-in-again" : null,
  };
}

/**
 * What the HQ line says while HQ's navigation is not read: a refusal, or that HQ is unavailable —
 * never that it is still being read, which a reload would paint in amber and take back a beat
 * later.
 */
export function hqNavigationTrouble(navigation: {
  readonly refusal: string | null;
  readonly capped: boolean;
  readonly retrying: boolean;
}): string | null {
  if (navigation.refusal !== null) return `Couldn't read your projects: ${navigation.refusal}`;
  if (navigation.capped || navigation.retrying) {
    return "Mate's servers aren't reachable. Check your connection, then try again.";
  }
  return null;
}
