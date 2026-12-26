import { CHANGE_REFUSED_KIND } from "@t3tools/client-runtime/data";
import {
  takenDraftOfCall,
  type ChangeRefusal,
  changeRefusalNotice,
} from "@t3tools/client-runtime/zerops/model";
import type { TimelineEntry } from "../../../session-logic";
import type { ZeropsMateIdentity } from "../../../zerops/mateIdentities";
import type { MessagesTimelineRowBody } from "./row";

interface TakenDraft {
  readonly at: number;
  readonly turnId: string | null | undefined;
  /** Null where its answer names none. */
  readonly change: { readonly appId: string; readonly number: number } | null;
}

/** What became of the Mate's Drafts so far: a refusal one of these settled is not drawn. */
export function draftsSettledBy(entries: ReadonlyArray<TimelineEntry>) {
  const drafts = {
    taken: [] as TakenDraft[],
    endedAt: -Infinity,
    ended: new Set<number>(),
  };
  for (const entry of entries) {
    if (entry.kind === "change-notice" && entry.event.phraseKey !== "commented") {
      drafts.ended.add(entry.event.changeRef.number);
      const at = Date.parse(entry.createdAt);
      if (at > drafts.endedAt) drafts.endedAt = at;
    } else if (entry.kind === "generic-call") {
      const taken = takenDraftOfCall({
        toolName: entry.entry.label,
        input: entry.entry.toolInput,
        completed: entry.entry.toolLifecycleStatus === "completed",
        resultText: entry.entry.detail,
      });
      if (taken !== null)
        drafts.taken.push({
          at: Date.parse(entry.entry.updatedAt ?? entry.createdAt),
          turnId: entry.entry.turnId,
          change: taken.change,
        });
    }
  }
  return drafts;
}

export function changeRefusalRow(
  entry: TimelineEntry,
  mate: Pick<ZeropsMateIdentity, "name" | "projectId"> | undefined,
  drafts: {
    /** The handovers HQ took: one settles a refusal before it or in its turn, unless each names another Draft. */
    readonly taken: ReadonlyArray<TakenDraft>;
    /** When one of the Mate's changes last merged or was dropped: room under HQ's open limit. */
    readonly endedAt: number;
    /** The Mate's changes that merged or were dropped, by number: its application's, one set. */
    readonly ended: ReadonlySet<number>;
  },
  /** The application the Mate is in: what a refusal on a push, which names none, was about. */
  appId: string | undefined,
): MessagesTimelineRowBody | null {
  const refusal: ChangeRefusal | null | undefined =
    entry.kind === "operation"
      ? entry.operation.changeRefused
      : entry.kind === "work" && entry.entry.sourceActivityKind === CHANGE_REFUSED_KIND
        ? { error: entry.entry.label }
        : undefined;
  if (refusal == null) return null;
  const { title, cause, press } = changeRefusalNotice(refusal, mate?.name);
  const returnedAt = entry.kind === "operation" ? entry.operation.returnedAt : undefined;
  const work = refusal.work;
  // A refusal on a push names no application: it was the Mate's.
  const workApp = work?.appId ?? appId;
  // The open limit holds until one of the Mate's changes merges or is dropped: then there is room.
  if (press === null && drafts.endedAt > Date.parse(returnedAt ?? entry.createdAt)) return null;
  const turnId =
    entry.kind === "operation"
      ? entry.operation.turnId
      : entry.kind === "work"
        ? entry.entry.turnId
        : undefined;
  if (
    press !== null &&
    (drafts.taken.some(
      ({ at, turnId: takenIn, change }) =>
        (at > Date.parse(returnedAt ?? entry.createdAt) ||
          (turnId != null && takenIn === turnId)) &&
        (work === undefined ||
          change === null ||
          (change.number === work.number && (workApp === undefined || change.appId === workApp))),
    ) ||
      (work !== undefined && drafts.ended.has(work.number)))
  )
    return null;
  const projectId = mate?.projectId;
  return {
    kind: "event",
    id: `refused:${entry.id}`,
    createdAt: entry.createdAt,
    event: {
      type: "failed",
      words: title,
      changeRefusal: {
        cause,
        error: refusal.error,
        fix:
          press === null
            ? null
            : {
                press,
                mate: projectId === undefined ? undefined : { projectId, groupId: undefined },
                problem: {
                  what: cause,
                  at: entry.createdAt,
                  ask: "Find out why, fix it, and try again.",
                  // The Draft it was refused on: the fix's turn names it from its first second.
                  ...(workApp === undefined || work === undefined
                    ? {}
                    : { about: { kind: "change", appId: workApp, number: work.number } }),
                },
              },
      },
    },
  };
}
