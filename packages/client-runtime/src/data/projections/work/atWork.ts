/**
 * Whether a Mate is at work on its Drafts (`draftAtWork`), over the turns its conversations are at
 * work on (`engineTurnsAtWork`, `conversationAtWork`): what the work door's `changeAtWork` and
 * `draftsAtWork` answer, and what waits on the reader leaves out.
 *
 * @module data/projections/work/atWork
 */
import { changeWorkKey } from "@t3tools/shared/hqWork";
import { draftAtWork, turnSubject, type TurnAtWork } from "../../../zerops/work/turnSubject.ts";
import { hqAppsScope } from "../../families/hqNavigation.ts";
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
  const environmentId = hqMateOverview.derive(read, { orgId, projectId: mateProjectId })?.identity
    ?.environmentId;
  if (environmentId === undefined) return [];
  const lines = hqAppMateWork.derive(read, { orgId, appId })[mateProjectId]?.work.lines ?? [];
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

/**
 * HQ's navigation of the application, its Mates' overviews and reports of their work, the rows and
 * held records of their conversations · the changes of the application whose Mate is at work on
 * them (`draftAtWork`), by Work key (`changeWorkKey`).
 */
export function appDraftsAtWork(
  read: ProjectionReads,
  { orgId, appId }: { readonly orgId: string; readonly appId: string },
): ReadonlySet<string> {
  const keys = new Set<string>();
  if (!read.members(hqAppsScope(orgId)).ids.includes(appId)) return keys;
  const app = read.fact("hqApp", appId);
  if (app.kind !== "known") return keys;
  const turns = new Map<string, ReadonlyArray<TurnAtWork>>();
  for (const change of app.value.changes ?? []) {
    if (!change.mateProjectId) continue;
    let mate = turns.get(change.mateProjectId);
    if (mate === undefined) {
      mate = mateTurnsAtWork(read, { orgId, appId, mateProjectId: change.mateProjectId });
      turns.set(change.mateProjectId, mate);
    }
    if (draftAtWork({ repository: change.repo, number: change.number }, mate))
      keys.add(changeWorkKey(change.repo, change.number));
  }
  return keys;
}
