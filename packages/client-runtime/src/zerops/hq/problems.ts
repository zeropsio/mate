import type { HqProblem } from "@t3tools/shared/hqProblems";
import type { ReviewFix } from "../reviewVerdict.ts";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import { settingsSetSaid } from "../phaseWords.ts";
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
            // The settings a write could not make are said in the finding's words, never as data.
            .filter(([key]) => key !== "settings")
            .map(
              ([key, value]) =>
                `${key}: ${typeof value === "string" ? value : JSON.stringify(value)}`,
            )
            .join(" · "),
  };
}

/** Who HQ says acts next, as a person reads it; an actor HQ adds later keeps HQ's own word. */
const NEXT_ACTOR: Readonly<Record<string, string>> = {
  person: "you",
  "application-mate": "a Mate of this project",
  author: "the change's author",
  administrator: "an administrator",
  "hq-operator": "whoever runs Mate for your organization",
};

/**
 * The actors whose fix is a change to the application's code or setup files: the Mate's to make, so
 * a surface offers *Ask ‹Mate› to fix it* in place of HQ's instruction.
 */
const MATE_ACTORS: ReadonlySet<string> = new Set(["author", "application-mate"]);

/** What a person reads of a finding HQ codes, and what they do next; `next` absent where the Mate acts. */
interface PersonWords {
  /**
   * By the service HQ names, and the tier it judged (`stage`, `production`) where it names one; the
   * finding itself where its words read more of it.
   */
  readonly what: (service: string, tier: string | undefined, problem: HqProblem) => string;
  readonly next?: string | ((problem: HqProblem) => string);
}

/** The settings a release could not write, by service, as HQ's finding lists them. */
const unwrittenSettings = (problem: HqProblem) => {
  const byService = new Map<string, Array<{ field: string; to: unknown }>>();
  for (const { service, field, to } of problem.evidence?.settings ?? [])
    byService.set(service, [...(byService.get(service) ?? []), { field, to }]);
  return byService;
};

/**
 * A settings write HQ could not make, in a sentence per service that names each setting and the value
 * the release carries, so a person whose next release never comes knows what to set.
 */
const settingsUnwritten = (problem: HqProblem): string =>
  [...unwrittenSettings(problem)]
    .map(([each, changes]) => `This release couldn't change ${settingsSetSaid(each, changes)}.`)
    .join(" ");

/**
 * What a person does about settings a release could not write: they were never changed. Where HQ could
 * not use its access to Production, an administrator restores it first.
 */
const settingsAgain = (problem: HqProblem): string => {
  const byService = unwrittenSettings(problem);
  const it = oneOrMany([...byService.values()].flat().length, "it", "them");
  const where = byService.size > 1 ? listWords([...byService.keys()]) : "the service";
  const access =
    problem.next.actor === "administrator"
      ? "An administrator has to restore Mate's access to Production first. "
      : "";
  return `${access}The next release tries again; to have ${it} now, set ${it} on ${where} in the Platform.`;
};

const AGAIN = "Review the release again.";

/**
 * Person words for HQ's release findings by code (`zeropsio/mate-hq:spec/delivery.md`, S18a): HQ
 * decides what is wrong and who acts; these say it in the product's words. HQ's own sentence and
 * instruction stay in the finding's details and in what the Mate is sent. A code that is also a
 * release refusal's says that refusal's words (`releaseRefusalSaid`), which name what to do; a
 * code with neither shows HQ's sentence.
 */
const PROBLEM_WORDS: Readonly<Record<string, PersonWords>> = {
  release_code_unpinned: {
    what: (s) =>
      `Production's setup files build ${s} from code this release doesn't carry, so ${s} can't be created.`,
  },
  release_declaration_missing: {
    what: (s) => `Production's setup files have no setup for ${s}, which this release deploys.`,
  },
  release_setup_missing: {
    what: (s) =>
      `Production's setup still lists ${s}, but the code's zerops.yaml has no setup for it.`,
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
  release_tier_unreadable: {
    what: () => "Production's setup file can't be read right now.",
  },
  release_declarations_unreadable: {
    what: () => "Production's setup files can't be read as services.",
  },
  release_validation_unavailable: {
    what: () => "Production's setup files can't be checked right now.",
    next: "Whoever runs Mate for your organization has to restore the check; then review the release again.",
  },
  release_platform_unavailable: {
    what: () => "The platform didn't answer a read this release needs.",
  },
  release_platform_refused: {
    what: () => "The platform refused a read this release needs.",
    next: "An administrator has to restore Mate's access; then review the release again.",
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
      `${s} is in the merged code, but ${tier === "stage" ? "Stage" : "Production"}'s setup has no service for it.`,
  },
  release_refused: {
    what: () => "This release was refused without a reason.",
    next: AGAIN,
  },
  service_stop_unverified: {
    what: (s) => `${s} may still run: its stop isn't confirmed.`,
    next: "Look at the service in the Platform, and stop it there if it still runs.",
  },
  service_start_unverified: {
    what: (s) => `${s} may not run: its start isn't confirmed.`,
    next: "Look at the service in the Platform, and start it there if it doesn't run.",
  },
  service_credential_unverified: {
    what: () => "Mate has no working access to this environment.",
    next: "An administrator has to restore Mate's access to it.",
  },
  service_observation_unverified: {
    what: () => "This environment's services couldn't be read.",
    next: "Deploy again; if it repeats, look at the environment in the Platform.",
  },
  service_settings_unverified: {
    what: (_service, _tier, problem) => settingsUnwritten(problem),
    next: settingsAgain,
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
    words?.what(problem.where.service ?? "a service", problem.where.tier, problem) ?? problem.what;
  // HQ's own next step is nobody's: it is said without a name.
  const actor = next.actor === "hq" ? undefined : (NEXT_ACTOR[next.actor] ?? next.actor);
  const action = `${next.action}${next.target === undefined ? "" : ` (${next.target})`}`;
  const hqNext = actor === undefined ? action : `${actor}: ${action}`;
  // What the reader does next: nothing said where the Mate's press stands or the words name it;
  // else the product's words, else HQ's.
  const wordsNext = typeof words?.next === "function" ? words.next(problem) : words?.next;
  const said =
    asksMate || wordsNext === ""
      ? undefined
      : (wordsNext ??
        (next.action === ""
          ? undefined
          : actor === undefined
            ? `Next: ${action}`
            : `Next, for ${actor}: ${action}`));
  // HQ's instruction is folded wherever the body says something else: the Mate's press, or words.
  const folded = next.action !== "" && (said === undefined || wordsNext !== undefined);
  const details: ReadonlyArray<{ readonly label: string; readonly value: string }> = [
    ...(what === problem.what ? [] : [{ label: "Finding", value: problem.what }]),
    ...(folded ? [{ label: "Next", value: hqNext }] : []),
    { label: "Where", value: shown.where },
    { label: "Rule", value: shown.rule },
    ...(shown.evidence === undefined ? [] : [{ label: "Evidence", value: shown.evidence }]),
  ];
  return { what, next: said, asksMate, details };
}

/**
 * HQ's findings that stand on an environment's page: about what it asked of its services, whichever
 * act it was, and that the recipe has no setup for it, so nothing is deployed there.
 */
const ENVIRONMENT_FINDING = /^(service_\w+_unverified|rollout_preparation_absent)$/;

/**
 * HQ's open findings about this Zerops project: something it asked of its services (a stop, a start,
 * a restart, settings, variables) did not happen or is not confirmed, or it could not ask, and none of
 * these is left out by its name, a kind HQ adds later neither; or a Stage was added, or given its key,
 * while the recipe has no setup for it, which no deploy exists to say.
 * A deploy's finding names its operation and stands at that deploy (`deployCauseOf`), and a release's
 * belongs to its sheet. Each stands until HQ's next verdict replaces it.
 */
export function environmentFindings(
  problems: ReadonlyArray<HqProblem> | undefined,
  projectId: string,
): ReadonlyArray<HqProblem> {
  return (problems ?? []).filter(
    ({ code, where }) => ENVIRONMENT_FINDING.test(code) && where.projectId === projectId,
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
