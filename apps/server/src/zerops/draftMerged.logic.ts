/**
 * Whether a merged Draft's main's previews run it, and the note that wakes the conversation that
 * handed the Draft over once they settle: pure, over HQ's word on the change and its repositories
 * and zcp's runs.
 *
 * @module draftMerged.logic
 */
import type { HqRun, MateChange } from "@t3tools/shared/hqChanges";
import { mainLineOf, runsMainSince } from "@t3tools/shared/hqChanges";
import type { HqMateState } from "@t3tools/shared/mateLink";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";

/** How long after its merge a Draft's conversation waits for main's previews before it is told anyway. */
export const MAIN_PREVIEW_BOUND_MS = 30 * 60_000;

/** A merged Draft as its wake reads it: its number, title and its merge in each repository. */
export interface MergedDraft {
  readonly number: number;
  /** Absent where HQ no longer lists the Draft: its note names the number alone. */
  readonly title?: string | undefined;
  readonly merges: ReadonlyMap<string, string>;
  /**
   * The repositories whose main's preview the Mate holds off `main` (`followedMergesOf`): their
   * merge is not waited on, and the note says they keep the version before.
   */
  readonly held?: ReadonlyArray<string> | undefined;
  /** HQ refuses an Update of one of `held`: a change is only partly merged there. */
  readonly landing?: true | undefined;
  /** What the person calls the branch it merged into (`mainNameOf`); absent, "main". */
  readonly main?: string | undefined;
}

/** The Draft `number` as HQ's changes name it once merged; none while unmerged or with no merge named. */
export const mergedDraftOf = (
  changes: ReadonlyArray<MateChange>,
  number: number,
): MergedDraft | undefined => {
  const change = changes.find((candidate) => candidate.number === number);
  if (change === undefined || change.state !== "merged") return undefined;
  const merges = new Map<string, string>();
  for (const { repo, mergedSha } of change.repos) {
    if (mergedSha !== null) merges.set(repo, mergedSha);
  }
  return merges.size === 0 ? undefined : { number, title: change.title, merges };
};

/**
 * What the person calls the branch the Draft merged into: GitHub's default branch where its code
 * repositories follow one of the same name (`branches`, by repository, as HQ names them), else
 * "main". The recipe repository is Mate's own and is not counted beside a code repository.
 */
export const mainNameOf = (draft: MergedDraft, branches: ReadonlyMap<string, string>): string => {
  const names = new Set(
    [...draft.merges.keys()]
      .filter((repo) => repo !== RECIPE_REPO)
      .map((repo) => branches.get(repo) ?? "main"),
  );
  const [name] = names;
  return names.size === 1 && name !== undefined ? name : "main";
};

/** Each repository's `main` head as HQ records it, by name. */
export const mainHeadsOf = (repos: HqMateState["repos"]): ReadonlyMap<string, string | null> =>
  new Map(repos.map((repo) => [repo.name, repo.mainHead]));

/**
 * The repositories whose main's preview the Mate holds off `main` (`stageHead` named and not
 * `main`'s head): a merged Draft's wake waits on none of them, as they never run the merge.
 *
 * On a repository whose `main` waits for a change to land whole (`landing`), `null` is also how HQ
 * keeps a Mate that follows `main` off it until then. A Mate holds or follows as a whole, so its
 * other repositories tell the two apart.
 */
const heldStagesOf = (repos: HqMateState["repos"]): ReadonlySet<string> => {
  const holds = repos.some(
    (repo) => repo.stageHead !== undefined && (repo.stageHead !== null || repo.landing !== true),
  );
  return new Set(
    repos.flatMap((repo) =>
      repo.stageHead !== undefined && repo.stageHead !== repo.mainHead && holds ? [repo.name] : [],
    ),
  );
};

/**
 * The merged Draft with only the merges of repositories whose main's preview follows `main`, and
 * the ones held named (`held`), so its note keeps why they do not run it.
 */
export const followedMergesOf = (draft: MergedDraft, repos: HqMateState["repos"]): MergedDraft => {
  const stages = heldStagesOf(repos);
  const held = [...draft.merges.keys()].filter((repo) => stages.has(repo));
  const { held: _held, landing: _landing, ...rest } = draft;
  if (held.length === 0) return rest;
  return {
    ...rest,
    merges: new Map([...draft.merges].filter(([repo]) => !stages.has(repo))),
    held,
    ...(repos.some((repo) => repo.landing === true && held.includes(repo.name))
      ? { landing: true as const }
      : {}),
  };
};

/**
 * Once the merged app runs the change, a request for services belongs to a later change.
 * Until then, a request for permission takes precedence over a failed build or a manual hold.
 * A repository that runs elsewhere on the Mate and has no main's preview yet waits for its first:
 * an imported app's is born by the very merge, and zcp keeps what the Draft ran on until it runs.
 * A row runs the Draft when the commit of its active version holds it ({@link runsMainSince}), a
 * failed row included: a later merge's failed build leaves it serving the Draft. It failed the
 * Draft only where zcp names the Draft's merge as its failed version's commit (`failedCommit`), so
 * a later merge's failure is never told as the Draft's.
 */
export type MainPreviewVerdict =
  | { readonly kind: "runs"; readonly hosts: ReadonlyArray<string> }
  | { readonly kind: "asks"; readonly services: ReadonlyArray<string> }
  | { readonly kind: "failed"; readonly hosts: ReadonlyArray<string> }
  | { readonly kind: "none" }
  /** Every repository it merged into is held off `main`: its main's preview keeps the version before. */
  | { readonly kind: "held"; readonly repos: ReadonlyArray<string> }
  | {
      readonly kind: "waiting";
      /** The commits rows run that neither the merge nor HQ's main head is: HQ may name them now. */
      readonly unnamed: ReadonlyArray<string>;
    };

export const mainPreviewVerdict = (
  draft: MergedDraft,
  mainHeads: ReadonlyMap<string, string | null>,
  runs: ReadonlyArray<HqRun> | undefined,
): MainPreviewVerdict => {
  // Runs zcp could not tell are no word on them: never `none`.
  if (runs === undefined) return { kind: "waiting", unnamed: [] };
  const merged = runs.filter((run) => draft.merges.has(run.repo));
  const mains = merged.filter((run) => run.slot === "main");
  const unborn = merged.some((run) => !mains.some((main) => main.repo === run.repo));
  // The Mate's state names no merge order, so main is known as the Draft's merge and its head.
  const since = (run: HqRun) => {
    const merge = draft.merges.get(run.repo);
    return runsMainSince(run, merge, mainLineOf([merge], mainHeads.get(run.repo)));
  };
  const ran = mains.filter(
    (run) =>
      (run.state === "running" || run.state === "asleep" || run.state === "failed") &&
      since(run) === true,
  );
  if (!unborn && ran.length === mains.length && ran.length > 0)
    return { kind: "runs", hosts: ran.map((run) => run.host) };
  const services = new Set(
    runs.flatMap((run) =>
      run.slot === "main" && (draft.merges.has(run.repo) || draft.held?.includes(run.repo))
        ? (run.awaits ?? [])
        : [],
    ),
  );
  if (services.size > 0) return { kind: "asks", services: [...services] };
  if (draft.merges.size === 0 && draft.held !== undefined && draft.held.length > 0)
    return { kind: "held", repos: draft.held };
  if (merged.length === 0) return { kind: "none" };
  const failed = mains.filter(
    (run) =>
      run.state === "failed" &&
      since(run) !== true &&
      run.failedCommit === draft.merges.get(run.repo),
  );
  if (ran.length + failed.length === mains.length && !unborn)
    return { kind: "failed", hosts: failed.map((run) => run.host) };
  return {
    kind: "waiting",
    unnamed: mains.flatMap((run) =>
      run.commit !== null && since(run) !== true ? [run.commit] : [],
    ),
  };
};

/**
 * What the agent does about a page of the merged app that fails: it repairs it, since the note is
 * the only turn that sees it. The fix is a Draft of its own, as main moves only by an Accept.
 */
const REPAIR =
  "a value it lacks you set with zerops_env on that service, and a fault in the code you fix in a new Draft";

/** Its echo ("I promised nothing") is noise to the person, so a note asks to mention only what was done. */
const IF_PROMISED =
  "do now whatever you told the person you would do once it merged, and mention it only if there was something";

/** The person knows these services as the app on main; Stage is the project's shared environment. */
const mainPreview = (hosts: string) =>
  `the merged app (${hosts}; call it the merged app to the person, never Stage or a hostname)`;

/**
 * How the person's message opens, whatever the verdict: that the Draft is on main, by the
 * branch's own name, comes first, and what it means for them after it.
 */
const opensWith = (draft: MergedDraft, rest: string) =>
  `tell the person, in their language, in a message that opens with "#${String(draft.number)} is on ${draft.main ?? "main"}${rest}"`;

/**
 * Where the person opens it: the wake can come before the first address is on, so none is named. One
 * that stays off is the agent's to turn on where the app answers HTTP, unless zcp's record says it is
 * kept closed (`publicAccess.intent` "none"): a worker needs none, and saying so is noise.
 */
const addressOf = (hosts: ReadonlyArray<string>) =>
  `${hosts.length === 1 ? "its" : "each one's"} public address (zerops_discover's subdomainUrl; it can take a few minutes. If an app that answers HTTP stays without one, turn it on with zerops_subdomain action="enable"; where its publicAccess intent is "none", it is kept closed on purpose: leave it off and say so. A worker that answers no HTTP needs no address, and no word of it)`;

const runsAt = (draft: MergedDraft, hosts: ReadonlyArray<string>) =>
  hosts.length === 1
    ? `${opensWith(draft, " and runs at [this address](<its public address>).")} (without "at …" when it has no public address)`
    : `${opensWith(draft, " and runs:")} and each public address as a link, named by what it serves (web, api)`;

const named = (draft: MergedDraft) =>
  draft.title === undefined
    ? `#${String(draft.number)}`
    : `#${String(draft.number)} "${draft.title}"`;

const hostsLine = (hosts: ReadonlyArray<string>) =>
  hosts.length === 1 ? hosts[0]! : `${hosts.slice(0, -1).join(", ")} and ${hosts.at(-1)!}`;

/** Why a held repository's main's preview does not run the merge: its stage updates only manually. */
const heldLine = (repos: ReadonlyArray<string>, draft: MergedDraft) =>
  `the merged app of ${hostsLine(repos)} is held at the previous version (it updates only manually, with Update${draft.landing === true ? ", which works again once the change that is only partly merged is merged whole" : ""}), so it does not run it yet`;

/** A note's added sentence for the repositories held off `main`, where some are. */
const heldToo = (draft: MergedDraft) =>
  draft.held === undefined || draft.held.length === 0
    ? ""
    : ` Also say that ${heldLine(draft.held, draft)}.`;

/** The note the Draft's conversation is woken with once its main's previews settled; none before. */
export const settledNote = (
  draft: MergedDraft,
  verdict: MainPreviewVerdict,
): string | undefined => {
  switch (verdict.kind) {
    case "runs": {
      const hosts = hostsLine(verdict.hosts);
      return `${named(draft)} merged, and ${mainPreview(hosts)} now runs it. Read ${addressOf(verdict.hosts)}, request the change's main routes there, one of each kind of page, and ${IF_PROMISED}. If a page fails, find out why and repair it now: ${REPAIR}. Then ${runsAt(draft, verdict.hosts)}; then one short line of what you saw there and, if a page failed, what failed and what you did about it. How you checked, such as a page that does not exist, stays out of it.${heldToo(draft)}`;
    }
    case "asks":
      return `${named(draft)} merged. The change itself is done. Do not create ${hostsLine(verdict.services)} or repair anything. Please ${opensWith(draft, ".")} Explain that the merged app here keeps its previous version until they allow Mate to create ${hostsLine(verdict.services)}. They can answer under Needs you, or on the merged app itself if they already chose Not now.`;
    case "failed":
      return `${named(draft)} merged, but ${mainPreview(hostsLine(verdict.hosts))} failed to build it. Find out why and repair it now: ${REPAIR}. Then ${opensWith(draft, ", but the merged app failed to build it.")}, and one short line of what failed and what you did about it.`;
    case "held":
      return `${named(draft)} merged; ${heldLine(verdict.repos, draft)}. Do now whatever you told the person you would do once it merged, and ${opensWith(draft, draft.landing === true ? "; the merged app can show it once the change that is only partly merged is merged whole, and then updated." : "; the merged app shows it after an Update.")}.`;
    case "none":
      return `${named(draft)} merged; no service runs its repository's main. Do now whatever you told the person you would do once it merged, and ${opensWith(draft, ".")}, and one short line of anything you did.`;
    case "waiting":
      return undefined;
  }
};

/** The note the Draft's conversation is woken with once {@link MAIN_PREVIEW_BOUND_MS} passed unsettled. */
export const boundNote = (draft: MergedDraft): string =>
  `${named(draft)} merged; Mate did not see the merged app run it within 30 minutes. Check the merged app and repair now what keeps it from running it: ${REPAIR}. Then ${opensWith(draft, "")}, and one short line of where it stands, with its public address as a link once it runs.`;
