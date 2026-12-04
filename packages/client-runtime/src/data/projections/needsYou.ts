import type { MateAttentionQuestion, ZeropsUserId } from "@t3tools/contracts";
import type { MateLiveView } from "@t3tools/shared/hqMates";
import type { HqWorkAsk } from "@t3tools/shared/hqWork";
import { mateMarkStateForThreadStatus } from "@t3tools/shared/threadStatus";

import { agentOwnershipAllowsTurns, resolveAgentOwnership } from "../../zerops/agentOwnership.ts";
import { mateSignInNeeded, type MateSignInStanding } from "../../zerops/mateSignIn.ts";
import { appWorkRecordId } from "../families/hqAppWork.ts";
import { hqAppsScope, placementsScope } from "../families/hqNavigation.ts";
import type { Projection } from "../store.ts";
import { appWorkRelease, type AppWorkRead } from "./appWork.ts";
import { boardWaitsOf } from "./boardWaits.ts";
import { sameValue } from "./equal.ts";
import { hqMateOverview } from "./hqMates.ts";
import { matesAttention } from "./mateAttention.ts";
import { mateSignIn } from "./mateSignIn.ts";
import { zeropsViewerId } from "./zeropsPeople.ts";

type CrewWait = {
  readonly kind: "crew";
  readonly projectId: string;
  readonly handle: string;
  readonly sourceKey: string;
} & (
  | { readonly need: "attention"; readonly code: string }
  | { readonly need: "chat"; readonly turnId: string | undefined }
  | { readonly need: "ready" }
);

/** An owner's key and the evidence needed to open that wait. */
export type NeedsYouItem = { readonly sourceKey: string } & (
  | {
      readonly kind: "work";
      readonly appId: string;
      readonly projectId: string | null;
      readonly ask: HqWorkAsk;
    }
  | {
      readonly kind: "board";
      readonly appId: string;
      readonly projectId: string | null;
      readonly need: "answer" | "broken-need" | "release-failed";
      readonly at?: string;
    }
  | {
      readonly kind: "mate";
      readonly projectId: string;
      readonly question: MateAttentionQuestion["kind"];
      readonly turnId: MateAttentionQuestion["turnId"];
    }
  | CrewWait
  | {
      readonly kind: "sign-in";
      readonly projectId: string;
      readonly need: Extract<MateSignInStanding, { readonly waitsOnViewer: boolean }>["need"];
    }
  | {
      readonly kind: "release";
      readonly appId: string;
      readonly action: NonNullable<AppWorkRead["releaseAction"]>;
    }
);

interface NeedsYouList {
  readonly items: ReadonlyArray<NeedsYouItem>;
  readonly count: number;
}

export interface NeedsYouRead extends NeedsYouList {
  readonly byMate: Readonly<Record<string, NeedsYouList>>;
}

function crewWaits(
  projectId: string,
  overview: MateLiveView | null,
  viewer: ZeropsUserId | undefined,
): ReadonlyArray<CrewWait> {
  if (overview?.presence.overview !== "live" || overview.crew?.status !== "applied") return [];
  const { crew } = overview;
  const fallback = crew.crewmates.find(({ lead }) => lead) ?? crew.crewmates[0];
  if (fallback === undefined) return [];
  const crewmates = new Map(crew.crewmates.map((mate) => [mate.handle, mate]));
  const base = { kind: "crew", projectId } as const;
  const rows = crew.attention.flatMap((row): ReadonlyArray<CrewWait> => {
    if (row.kind === "ready-to-land") return [];
    const mate = (row.handle === null ? undefined : crewmates.get(row.handle)) ?? fallback;
    return [{ ...base, handle: mate.handle, sourceKey: row.id, need: "attention", code: row.kind }];
  });
  const named = new Set(rows.map(({ handle }) => handle));
  const chats = crew.crewmates.flatMap((mate): ReadonlyArray<CrewWait> => {
    if (
      mate.threadKind === null ||
      mateMarkStateForThreadStatus(mate.threadKind) !== "needs" ||
      named.has(mate.handle)
    )
      return [];
    return [
      { ...base, handle: mate.handle, sourceKey: mate.handle, need: "chat", turnId: mate.turnId },
    ];
  });
  const ready = crew.personLands
    ? crew.readyTasks.flatMap((task): ReadonlyArray<CrewWait> => {
        const owner = crewmates.get(task.owner);
        const login = owner?.loginKey == null ? undefined : overview.logins?.[owner.loginKey];
        if (
          login !== undefined &&
          !login.token &&
          !agentOwnershipAllowsTurns(
            resolveAgentOwnership({
              credPresent: login.present,
              authorizedBy: login.signedInBy === null ? undefined : { subject: login.signedInBy },
              viewerSubject: viewer,
            }),
          )
        )
          return [];
        return [{ ...base, handle: (owner ?? fallback).handle, sourceKey: task.id, need: "ready" }];
      })
    : [];
  return [...rows, ...chats, ...ready];
}

/** The current viewer's waits in one organization, indexed by the keys the owners publish. */
export const needsYou: Projection<string, NeedsYouRead> = {
  name: "needsYou",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const items: Array<NeedsYouItem> = [];
    const viewer = zeropsViewerId(read, orgId);
    const attention = matesAttention.derive(read, orgId);
    const selectedMates = new Map<string, string>();
    for (const projectId of read.members(placementsScope(orgId)).ids) {
      const placement = read.fact("placement", projectId);
      if (placement.kind !== "known") continue;
      const { appId, mate, person } = placement.value;
      if (mate == null) continue;
      if (appId != null && mate.work != null && "key" in mate.work)
        selectedMates.set(appWorkRecordId(appId, `work:${mate.work.key}`), projectId);

      if (person?.waitsOnViewer === true) {
        const current = attention[projectId];
        if (current?.live === true && current.attention !== null) {
          // The aggregate waiting count can include questions past the published keys.
          for (const question of current.attention.questions)
            items.push({
              kind: "mate",
              projectId,
              sourceKey: question.threadId,
              question: question.kind,
              turnId: question.turnId,
            });
        }
        items.push(
          ...crewWaits(projectId, hqMateOverview.derive(read, { orgId, projectId }), viewer),
        );
      }

      const signIn = mateSignIn.derive(read, { orgId, projectId, viewer });
      if (mateSignInNeeded(signIn) && signIn.waitsOnViewer)
        items.push({ kind: "sign-in", projectId, sourceKey: projectId, need: signIn.need });
    }

    const mateForWork = (appId: string, key: string): string | null => {
      const rowId = appWorkRecordId(appId, `work:${key}`);
      const row = read.fact("hqAppWork", rowId);
      const mate =
        row.kind === "known" && row.value.kind === "row" ? row.value.value?.mate : undefined;
      return mate === undefined ? (selectedMates.get(rowId) ?? null) : mate;
    };
    for (const appId of read.members(hqAppsScope(orgId)).ids) {
      const fact = read.fact("hqApp", appId);
      if (fact.kind !== "known") continue;
      const app = fact.value;
      const asks = Object.entries(app.asks ?? {});
      const seen = new Set(asks.map(([key]) => key));
      for (const [sourceKey, ask] of asks)
        items.push({
          kind: "work",
          appId,
          projectId: mateForWork(appId, sourceKey),
          sourceKey,
          ask,
        });

      const board = boardWaitsOf(app, appId, viewer);
      for (const [waits, need] of [
        [board.asksYou, "answer"],
        [board.heldBroken, "broken-need"],
      ] as const) {
        for (const task of waits) {
          const sourceKey = `t:${task.taskId}`;
          if (seen.has(sourceKey)) continue;
          seen.add(sourceKey);
          items.push({
            kind: "board",
            appId,
            projectId: mateForWork(appId, sourceKey),
            sourceKey,
            need,
            at: task.at,
          });
        }
      }
      if (board.failed !== undefined)
        items.push({
          kind: "board",
          appId,
          projectId: null,
          sourceKey: board.failed.key,
          need: "release-failed",
        });

      const release = appWorkRelease(read, orgId, appId);
      if (release?.releaseAction !== undefined)
        items.push({
          kind: "release",
          appId,
          sourceKey: release.candidate,
          action: release.releaseAction,
        });
    }
    const byMate = new Map<string, Array<NeedsYouItem>>();
    for (const item of items) {
      if (!("projectId" in item) || item.projectId === null) continue;
      const waits = byMate.get(item.projectId) ?? [];
      waits.push(item);
      byMate.set(item.projectId, waits);
    }
    return {
      items,
      count: items.length,
      byMate: Object.fromEntries(
        [...byMate].map(([projectId, waits]) => [projectId, { items: waits, count: waits.length }]),
      ),
    };
  },
  equals: sameValue,
};
