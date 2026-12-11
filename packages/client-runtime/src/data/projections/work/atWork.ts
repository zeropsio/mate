/**
 * Whether a Mate is at work on its Drafts, over the turns its conversations are at
 * work on (`engineTurnsAtWork`, `conversationAtWork`): what the work door's `changeAtWork` and
 * each Draft's mark (`draftMark`'s `atWork`) answer.
 *
 * @module data/projections/work/atWork
 */
import { turnSubject, type TurnAtWork } from "../../../zerops/work/turnSubject.ts";
import type { ProjectionReads } from "../../store.ts";
import { hqMateOverview } from "../hqMates.ts";
import { hqAppMateWork } from "../hqNavigation.ts";
import { engineTurnsAtWork } from "../mateEngine.ts";

/**
 * The turns a Mate is at work on (`engineTurnsAtWork`), each conversation also naming the Drafts
 * whose copy HQ's report of the Mate's work says it holds: where their cards stand, whether or not
 * the account holds its records. A helper's copy is the crew's, never its chat's.
 */
export function mateTurnsAtWork(
  read: ProjectionReads,
  { orgId, appId, mateProjectId }: { orgId: string; appId: string; mateProjectId: string },
): ReadonlyArray<TurnAtWork> {
  const environmentId = read.derived(hqMateOverview, { orgId, projectId: mateProjectId })?.identity
    ?.environmentId;
  if (environmentId === undefined) return [];
  const lines = read.derived(hqAppMateWork, { orgId, appId })[mateProjectId]?.work.lines ?? [];
  return engineTurnsAtWork
    .derive(read, environmentId)
    .map(({ conversationId, subject, named }) => ({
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
    }));
}
