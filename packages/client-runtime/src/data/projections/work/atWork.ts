/**
 * Whether a Mate is at work on its Drafts, over the turns its conversations are at
 * work on (`engineTurnsAtWork`, `conversationAtWork`) and the runs of its crews that work in a
 * Draft (`crewsAtWorkInDrafts`): what the work door's `changeAtWork` and each Draft's mark
 * (`draftMark`'s `atWork`) answer.
 *
 * @module data/projections/work/atWork
 */
import type { CrewSnapshot } from "@t3tools/contracts";

import { crewsAtWorkInDrafts } from "../../../zerops/crew/crewWork.ts";
import type { ProcessCrew } from "../../../zerops/work/processSteps.ts";
import { turnSubject, type TurnAtWork } from "../../../zerops/work/turnSubject.ts";
import { mateFeedId } from "../../families/mateFeeds.ts";
import type { ProjectionReads } from "../../store.ts";
import { hqMateOverview } from "../hqMates.ts";
import { hqAppMateWork } from "../hqNavigation.ts";
import { engineTurnsAtWork } from "../mateEngine.ts";

/**
 * The crews of a Mate whose runs work in a Draft now, by its number: each crew whose own feed the
 * store holds as its feed tells it (the shown crew's, the crew at work else its first, and each
 * other crew's), and every other crew as HQ's crew digest of the Mate names it (`runs`), so a Mate
 * whose feeds no surface holds answers the same.
 */
export function mateCrewsAtWork(
  read: ProjectionReads,
  { orgId, mateProjectId }: { orgId: string; mateProjectId: string },
): ReadonlyMap<number, ProcessCrew> {
  const overview = read.derived(hqMateOverview, { orgId, projectId: mateProjectId });
  const environmentId = overview?.identity?.environmentId;
  if (environmentId === undefined) return new Map();
  const digest = overview?.crew?.status === "applied" ? (overview.crew.runs ?? []) : [];
  const feed = (input: Readonly<Record<string, unknown>>) =>
    read.fact("mateCrew", mateFeedId({ family: "mateCrew", environmentId, input }));
  const shown = feed({});
  const held: Array<CrewSnapshot> = shown.kind === "known" ? [shown.value.snapshot] : [];
  const others = new Set([
    ...(shown.kind === "known" ? shown.value.snapshot.crews : []),
    ...digest.map((run) => run.crew),
  ]);
  for (const crewId of others) {
    if (held.some((snapshot) => snapshot.crewId === crewId)) continue;
    const own = feed({ crewId });
    if (own.kind === "known") held.push(own.value.snapshot);
  }
  const atWork = new Map<number, ProcessCrew>();
  for (const run of digest) {
    if (held.some((snapshot) => snapshot.crewId === run.crew)) continue;
    // Its faces are its feed's: the Draft's card holds that feed, which then answers for it.
    atWork.set(run.draft, {
      name: run.name,
      builders: [],
      run: { environmentId, crewId: run.crew },
    });
  }
  for (const [number, crew] of crewsAtWorkInDrafts(held, environmentId)) atWork.set(number, crew);
  return atWork;
}

/**
 * The turns a Mate is at work on (`engineTurnsAtWork`), each conversation also naming the Drafts
 * whose copy HQ's report of the Mate's work says it holds: where their cards stand, whether or not
 * the account holds its records. A helper's copy is the crew's, never its chat's. A crew's run in a
 * Draft (`mateCrewsAtWork`, from its feed or HQ's digest) is at work on that Draft: its next
 * landing pushes to it.
 */
export function mateTurnsAtWork(
  read: ProjectionReads,
  { orgId, appId, mateProjectId }: { orgId: string; appId: string; mateProjectId: string },
): ReadonlyArray<TurnAtWork> {
  const environmentId = read.derived(hqMateOverview, { orgId, projectId: mateProjectId })?.identity
    ?.environmentId;
  if (environmentId === undefined) return [];
  const lines = read.derived(hqAppMateWork, { orgId, appId })[mateProjectId]?.work.lines ?? [];
  const crews = [...mateCrewsAtWork(read, { orgId, mateProjectId }).keys()].map((number) => ({
    subject: [{ number }],
    named: [],
  }));
  return [
    ...engineTurnsAtWork.derive(read, environmentId).map(({ conversationId, subject, named }) => ({
      subject,
      named: turnSubject(undefined, [
        ...named,
        ...lines.flatMap((line) =>
          line.change === undefined ||
          line.kind === "helper" ||
          line.holder?.conversationId !== conversationId
            ? []
            : [{ repository: line.repo, number: line.change }],
        ),
      ]),
    })),
    ...crews,
  ];
}
