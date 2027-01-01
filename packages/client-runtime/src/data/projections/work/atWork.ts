/**
 * Whether a Mate is at work on its Drafts, over what each of its conversations whose runs go on is
 * known to work on (`workingOn`: what its row says its runs are about), the Drafts whose copy it
 * holds, and the runs of its crews that work in a Draft (`crewsInDrafts`): what each Draft's reading (`workReading`'s `atWork`, its
 * mark and card) and its side panel (`changeSheet`) answer, whether or not the account holds the
 * conversations' records. A Draft merged or dropped is never at work.
 *
 * @module data/projections/work/atWork
 */
import type { CrewSnapshot } from "@t3tools/contracts";
import type { HqMateWork } from "@t3tools/shared/hqStream";

import { crewsInDrafts } from "../../../zerops/crew/crewWork.ts";
import type { ProcessCrew } from "../../../zerops/work/processSteps.ts";
import {
  turnSubject,
  type ConversationWork,
  type TurnDraft,
} from "../../../zerops/work/turnSubject.ts";
import { knownAppChanges } from "../../families/hqNavigation.ts";
import { engineFactId, engineRowsKey, engineRowsScope } from "../../families/mateEngine.ts";
import { mateFeedId } from "../../families/mateFeeds.ts";
import type { ProjectionReads } from "../../store.ts";
import { hqMateOverview } from "../hqMates.ts";
import { hqAppMateWork } from "../hqNavigation.ts";
import { conversationsAtWork, engineConversationsAtWork } from "../mateEngine.ts";

/**
 * The crew of each of a Mate's Drafts a crew's last run worked in, by its number (`crewsInDrafts`):
 * at work there while the run is on, its history once it ended. Each crew whose own feed the store
 * holds as its feed tells it (the shown crew's, the crew at work else its first, and each other
 * crew's), and every other crew at work as HQ's crew digest of the Mate names it (`runs`), so a
 * Mate whose feeds no surface holds answers the same for the work on. A run that ended is told only
 * by its crew's feed: the digest names runs on.
 */
export function mateCrewsInDrafts(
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
  for (const [number, crew] of crewsInDrafts(held, environmentId)) atWork.set(number, crew);
  return atWork;
}

/** The crews of a Mate whose runs work in a Draft now (`mateCrewsInDrafts` with a run on). */
export function mateCrewsAtWork(
  read: ProjectionReads,
  key: { orgId: string; mateProjectId: string },
): ReadonlyMap<number, ProcessCrew> {
  return new Map([...mateCrewsInDrafts(read, key)].filter(([, crew]) => crew.run !== undefined));
}

/**
 * The Drafts of the application whose copy a conversation holds, as HQ's report of the Mate's work
 * there says it: its copy stays bound to their branch, one its project setup opened too. A
 * helper's copy is the crew's, never its chat's.
 */
function draftsHeld(
  lines: HqMateWork["lines"],
  conversationId: string,
  appId: string,
): ReadonlyArray<TurnDraft> {
  return turnSubject(
    lines.flatMap((line) =>
      line.change === undefined ||
      line.kind === "helper" ||
      line.holder?.conversationId !== conversationId
        ? []
        : [{ appId, number: line.change }],
    ),
  );
}

/**
 * What each of a Mate's conversations whose runs go on, wait on the person or are paused does to
 * its Drafts (`ConversationWork`): what its row says its runs are about, and, while its runs go on,
 * the Drafts whose copy HQ's report says it holds, as it says now, so a copy moved to another Draft
 * mid-turn takes its hold along; one waiting on the person or paused edits nothing meanwhile. Each
 * conversation's row is the one its Mate's own live link holds, else HQ's relay of it, so a page that
 * holds none of the Mate's conversations (the Board, the project's page, another Mate's
 * conversation) reads its turns as its conversation's page does. Each Draft a crew's run
 * works in (`mateCrewsAtWork`, from its feed or HQ's digest) is known: its next landing pushes to
 * it. Never a Draft HQ's navigation no longer lists open (merged or dropped). What `draftAtWork`
 * reads.
 */
export function mateTurnsAtWork(
  read: ProjectionReads,
  { orgId, appId, mateProjectId }: { orgId: string; appId: string; mateProjectId: string },
  directOnly = false,
): ReadonlyArray<ConversationWork> {
  const overview = read.derived(hqMateOverview, { orgId, projectId: mateProjectId });
  const environmentId = overview?.identity?.environmentId;
  if (environmentId === undefined) return [];
  // The rows its own live link holds outrank HQ's relay, which may lag them. A link cut or let go
  // leaves its rows as they last were: the relay then outranks them.
  const live = read.phase(engineRowsScope(environmentId)) === "live";
  if (directOnly && !live) return [];
  const own = read.index("engineRowsOf", engineRowsKey(environmentId));
  const relay = directOnly ? undefined : overview?.conversations;
  const relayed = (relay ?? []).filter(
    (row) => !live || !own.has(engineFactId(environmentId, row.conversationId)),
  );
  // HQ's navigation lists the application's open changes: one merged or dropped leaves it, and a
  // Draft of another application (a run from before its Mate moved) is never one of them.
  const listedChanges = knownAppChanges(read, appId)?.changes;
  const open =
    listedChanges === undefined ? undefined : new Set(listedChanges.map((change) => change.number));
  const listed = (drafts: ReadonlyArray<TurnDraft>) =>
    drafts.filter(
      (draft) => draft.appId === appId && (open === undefined || open.has(draft.number)),
    );
  const lines = read.derived(hqAppMateWork, { orgId, appId })[mateProjectId]?.work.lines ?? [];
  const crews = directOnly
    ? []
    : [...mateCrewsAtWork(read, { orgId, mateProjectId }).keys()].map((number) => ({
        known: listed([{ appId, number }]),
        held: [],
      }));
  return [
    ...[
      ...(live || relay === undefined
        ? read.derived(engineConversationsAtWork, environmentId)
        : []),
      ...conversationsAtWork(relayed),
    ].map(({ conversationId, about, runsOn, resumesAt }) =>
      resumesAt !== undefined
        ? { known: listed(about), held: [], resumesAt }
        : {
            known: listed(about),
            held: runsOn ? listed(draftsHeld(lines, conversationId, appId)) : [],
          },
    ),
    ...crews,
  ];
}
