import type { HqProblem } from "@t3tools/shared/hqProblems";
import type { ReviewFix } from "../reviewVerdict.ts";
import { releaseRefusalSaid } from "./refusals.ts";

/** Render HQ's finding without deriving a second classification or remedy. */
export function problemPresentation(problem: HqProblem) {
  const { where, rule, next, evidence } = problem;
  return {
    what: problem.what,
    where: Object.entries(where)
      .map(([key, value]) => `${key}: ${String(value)}`)
      .join(" · "),
    rule: [
      rule.source,
      rule.code,
      rule.schemaPath,
      rule.instancePath,
      rule.schemaUrl,
      rule.schemaDigest,
    ]
      .filter((value) => value !== undefined)
      .join(" · "),
    next: `${next.actor}: ${next.action}${next.target === undefined ? "" : ` (${next.target})`}`,
    evidence:
      evidence === undefined
        ? undefined
        : Object.entries(evidence)
            .map(([key, value]) => `${key}: ${value}`)
            .join(" · "),
  };
}

/** Who HQ says acts next, as a person reads it; an actor HQ adds later keeps HQ's own word. */
const NEXT_ACTOR: Readonly<Record<string, string>> = {
  person: "you",
  "application-mate": "a Mate of this project",
  author: "the change's author",
  administrator: "an administrator",
  "hq-operator": "whoever runs HQ",
  hq: "HQ",
};

/**
 * The actors whose fix is a change to the application's code or setup files: the Mate's to make, so
 * a surface offers *Ask ‹Mate› to fix it* in place of HQ's instruction.
 */
const MATE_ACTORS: ReadonlySet<string> = new Set(["author", "application-mate"]);

/** What a person reads of a finding HQ codes, and what they do next; `next` absent where the Mate acts. */
interface PersonWords {
  /** By the service HQ names, and the tier it judged (`stage`, `production`) where it names one. */
  readonly what: (service: string, tier: string | undefined) => string;
  readonly next?: string;
}

const AGAIN = "Review the release again.";

/**
 * Person words for HQ's release findings by code (`mate-hq:spec/delivery.md`, S18a): HQ decides
 * what is wrong and who acts; these say it in the product's words. HQ's own sentence and
 * instruction stay in the finding's details and in what the Mate is sent. A code that is also a
 * release refusal's says that refusal's words (`releaseRefusalSaid`), which name what to do; a code
 * with neither shows HQ's sentence.
 */
const PROBLEM_WORDS: Readonly<Record<string, PersonWords>> = {
  release_code_unpinned: {
    what: (s) =>
      `Production's setup files build ${s} from code this release doesn't carry, so ${s} can't be created.`,
  },
  release_declaration_missing: {
    what: (s) => `Production's setup files have no setup for ${s}, which this release deploys.`,
  },
  release_creation_refused: { what: () => "Production's setup files can't be used as they are." },
  release_settings_unnormalized: {
    what: (s) => `Production's setup for ${s} can't be turned into settings.`,
  },
  release_import_unnormalized: {
    what: () => "Production's setup file can't be turned into settings.",
  },
  release_schema_invalid: { what: (s) => `Production's setup for ${s} breaks a platform rule.` },
  release_tier_not_yaml: { what: () => "Production's setup file isn't valid YAML." },
  release_tier_too_large: {
    what: () => "Production's setup file is over 1 MiB, too large to read.",
  },
  release_tier_unreadable: {
    what: () => "Production's setup file can't be read right now.",
    next: AGAIN,
  },
  release_declarations_unreadable: {
    what: () => "Production's setup files can't be read as services.",
  },
  release_validation_unavailable: {
    what: () => "Production's setup files can't be checked right now.",
    next: AGAIN,
  },
  release_platform_unavailable: {
    what: () => "The platform didn't answer a read this release needs.",
    next: AGAIN,
  },
  release_platform_refused: {
    what: () => "The platform refused a read this release needs.",
    next: "An administrator has to restore HQ's access; then review the release again.",
  },
  release_identity_ambiguous: {
    what: (s) => `Production has more than one ${s}.`,
    next: "Remove the extra one in Production, then review the release again.",
  },
  release_creation_unknown: {
    what: (s) => `Creating ${s} in Production hasn't answered yet.`,
    next: "Wait for it to finish, then review the release again. Don't create it again.",
  },
  release_identity_missing: {
    what: (s) => `${s}, which an earlier release made, is missing from Production.`,
    next: "Look at Production's services, then review the release again.",
  },
  tier_runtime_missing: {
    what: (s, tier) =>
      `${tier === "stage" ? "Stage" : "Production"}'s setup files have no ${s}, which the project runs, so it would come up without it.`,
  },
  release_refused: {
    what: () => "HQ refused this release without naming why.",
    next: "Review the release again. If it's refused again, ask the Mate to look into it.",
  },
};

/**
 * HQ's finding as a person reads it: what is wrong, in the product's words where HQ's code has
 * them, then what they do next — or, where the fix is a change the Mate makes (`asksMate`), no
 * instruction: the surface offers *Ask ‹Mate› to fix it*, which sends the whole finding. HQ's own
 * sentence, instruction and identifiers (where, rule, evidence) are a person's to quote, kept in
 * `details`, shown folded.
 */
export function problemSaid(problem: HqProblem) {
  const shown = problemPresentation(problem);
  const { next } = problem;
  const refusal = releaseRefusalSaid(problem.code);
  const words: PersonWords | undefined =
    PROBLEM_WORDS[problem.code] ??
    (refusal === undefined ? undefined : { what: () => refusal, next: "" });
  const asksMate = MATE_ACTORS.has(next.actor);
  const what =
    words?.what(problem.where.service ?? "a service", problem.where.tier) ?? problem.what;
  const actor = NEXT_ACTOR[next.actor] ?? next.actor;
  const action = `${next.action}${next.target === undefined ? "" : ` (${next.target})`}`;
  const hqNext = `${actor}: ${action}`;
  // What the reader does next: nothing said where the Mate's press stands or the words name it;
  // else the product's words, else HQ's.
  const said =
    asksMate || words?.next === ""
      ? undefined
      : (words?.next ?? (next.action === "" ? undefined : `Next, for ${actor}: ${action}`));
  // HQ's instruction is folded wherever the body says something else: the Mate's press, or words.
  const folded = next.action !== "" && (said === undefined || words?.next !== undefined);
  const details: ReadonlyArray<{ readonly label: string; readonly value: string }> = [
    ...(what === problem.what ? [] : [{ label: "HQ said", value: problem.what }]),
    ...(folded ? [{ label: "Next", value: hqNext }] : []),
    { label: "Where", value: shown.where },
    { label: "Rule", value: shown.rule },
    ...(shown.evidence === undefined ? [] : [{ label: "Evidence", value: shown.evidence }]),
  ];
  /** A read HQ could not make just now (`TEMPORARY`): asked again, it may pass. */
  const temporary = TEMPORARY.has(problem.code);
  return { what, next: said, asksMate, temporary, details };
}

/**
 * HQ's findings that are each a read it could not make just now (a setup file, the platform's
 * check, the platform): asked again, the review may pass. Any other finding stands until fixed.
 */
const TEMPORARY: ReadonlySet<string> = new Set([
  "release_tier_unreadable",
  "release_validation_unavailable",
  "release_platform_unavailable",
]);

/** Every finding is temporary (`TEMPORARY`): the review is asked again, nothing is fixed. */
export const problemsTemporary = (problems: ReadonlyArray<HqProblem>): boolean =>
  problems.length > 0 && problems.every(({ code }) => TEMPORARY.has(code));

/**
 * HQ's open findings that a service stop it asked for in this Zerops project is not confirmed. Each
 * stands until HQ's next verdict on the same rollout replaces it; none says the service stopped.
 */
export function unverifiedStops(
  problems: ReadonlyArray<HqProblem> | undefined,
  projectId: string,
): ReadonlyArray<HqProblem> {
  return (problems ?? []).filter(
    ({ code, where }) => code === "service_stop_unverified" && where.projectId === projectId,
  );
}

/** The fix composer receives the same findings the person can read. */
export function problemsFix(problems: ReadonlyArray<HqProblem>): ReviewFix | undefined {
  if (problems.length === 0) return undefined;
  return {
    verb: "address it",
    problem: {
      what: problems.map((problem) => problem.what).join("\n"),
      ask: problems.map((problem) => problemPresentation(problem).next).join("\n"),
      problems,
    },
  };
}
