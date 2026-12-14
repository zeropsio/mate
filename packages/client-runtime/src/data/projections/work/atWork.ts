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
 * The crews of a Mate whose runs work in a Draft now, by its number, as its crew feeds tell them:
 * the shown crew's (the crew at work, else its first) and each other crew's it lists whose own feed
 * is held. A Mate whose feeds no surface holds tells none.
 */
export function mateCrewsAtWork(
  read: ProjectionReads,
  { orgId, mateProjectId }: { orgId: string; mateProjectId: string },
): ReadonlyMap<number, ProcessCrew> {
  const environmentId = read.derived(hqMateOverview, { orgId, projectId: mateProjectId })?.identity
    ?.environmentId;
  if (environmentId === undefined) return new Map();
  // A feed no surface holds tells no run: HQ's ask of the reader stands, as for a Mate not read.
  const feed = (input: Readonly<Record<string, unknown>>) =>
    read.fact("mateCrew", mateFeedId({ family: "mateCrew", environmentId, input }));
  const shown = feed({});
  if (shown.kind !== "known") return new Map();
  const crews: Array<CrewSnapshot> = [shown.value.snapshot];
  for (const crewId of shown.value.snapshot.crews) {
    if (crewId === shown.value.snapshot.crewId) continue;
    const own = feed({ crewId });
    if (own.kind === "known") crews.push(own.value.snapshot);
  }
  return crewsAtWorkInDrafts(crews, environmentId);
}

/**
 * The turns a Mate is at work on (`engineTurnsAtWork`), each conversation also naming the Drafts
 * whose copy HQ's report of the Mate's work says it holds: where their cards stand, whether or not
 * the account holds its records. A helper's copy is the crew's, never its chat's. A crew's run in a
 * Draft (`mateCrewsAtWork`) is at work on that Draft: its next landing pushes to it.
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
