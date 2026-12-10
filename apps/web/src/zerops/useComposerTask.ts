/**
 * The composer's task entry as a conversation reads it (`composerTask.ts`): where it may put a task
 * and who may take it, the manual put through HQ (the Board's New task's too), and the tasks put
 * from the conversation as written.
 */
import { useMemo } from "react";

import type { HqPutTaskRequest } from "@t3tools/shared/hqIntake";
import { BOARD_TITLE_MAX } from "@t3tools/shared/hqIntake";

import { briefOfDraft, briefOverBy } from "./boardBrief";
import {
  boardPutsHere,
  manualTaskPut,
  type BoardPutHere,
  type ComposerTaskChoice,
  type ComposerTaskTaker,
} from "./composerTask";
import { useBoardOffers, useMateFaces } from "./useBoardTasks";
import { useMateRow } from "./useMateRow";
import { useAppTaskPut, useAppTaskSource, useBoardTaskWrites } from "./useTaskSourceSettings";

/** Where the composer may put a task: the Mate's application, the Mate, and who may take it. */
export interface ComposerBoardTask {
  readonly appId: string;
  readonly mateProjectId: string;
  readonly mateName: string;
  readonly takers: ReadonlyArray<ComposerTaskTaker>;
}

/**
 * The composer's task entry for Mate `mateProjectId`: where the Board's rule lets the person put from
 * it (never a Reader), with the application's Mates the person's list names as who may take it;
 * `null`: Chat alone.
 */
export function useComposerBoardTask(mateProjectId: string | undefined): ComposerBoardTask | null {
  const app = useMateRow(mateProjectId).application;
  const putFrom = useBoardOffers(app?.id ?? null)?.putFrom;
  const faces = useMateFaces();
  return useMemo(() => {
    if (app == null || mateProjectId === undefined || putFrom?.includes(mateProjectId) !== true)
      return null;
    return {
      appId: app.id,
      mateProjectId,
      mateName: faces.get(mateProjectId)?.name ?? "Your Mate",
      takers: putFrom.flatMap((projectId) => {
        const face = faces.get(projectId);
        return face === undefined ? [] : [{ projectId, face }];
      }),
    };
  }, [app, mateProjectId, putFrom, faces]);
}

type DraftPictures = Parameters<typeof briefOfDraft>[1];

/**
 * A manual task as its door holds it: its title, its text and pictures, for whom, and the
 * conversation it is put from (none: the Board's New task).
 */
export interface ManualTaskDraft {
  readonly title: string;
  readonly draft: string;
  readonly pictures: DraftPictures;
  readonly from?:
    | {
        readonly mateProjectId: string;
        readonly conversationId: string;
        readonly itemId?: string | undefined;
      }
    | undefined;
  readonly choice: ComposerTaskChoice;
}

/**
 * A manual task's put to application `appId`'s Board, pressed on `card`, as the composer's task as
 * written and the Board's New task both put: where the last press stands, the longest title HQ
 * keeps, whether it may put at all, the put's check (`manualTaskPut`, the brief counted with its
 * pictures) and the put itself with the pictures' files.
 */
export function useManualTaskPut(appId: string | null, card: string) {
  const writes = useBoardTaskWrites(appId);
  const put = useAppTaskPut(appId, card);
  return useMemo(
    () => ({
      put,
      titleMax: BOARD_TITLE_MAX,
      ready: writes !== null,
      check: (task: ManualTaskDraft) =>
        manualTaskPut({
          title: task.title,
          brief: briefOfDraft(task.draft, task.pictures),
          over: briefOverBy(task.draft, task.pictures),
          from: task.from,
          choice: task.choice,
        }),
      send: (request: HqPutTaskRequest, files: ReadonlyArray<Blob>) =>
        writes === null ? Promise.resolve(null) : writes.put(card, request, files),
    }),
    [card, put, writes],
  );
}

const NONE: ReadonlyArray<BoardPutHere> = [];

/**
 * The tasks the person put from conversation `conversationId` of Mate `mateProjectId` as written,
 * from application `appId`'s Board (the read opening the Mate makes already): each one's trace
 * card. A task a board ask of the conversation put (`boardAsks`' `put`) is that ask's card. None
 * while the Board is not read, or where there is no application (`appId` `null`).
 */
export function useBoardPutsHere(
  appId: string | null,
  mateProjectId: string | undefined,
  conversationId: string | undefined,
  boardAsks: ReadonlyArray<{ readonly put: ReadonlyArray<string> }>,
): ReadonlyArray<BoardPutHere> {
  const here = mateProjectId === undefined || conversationId === undefined ? null : appId;
  const setting = useAppTaskSource("hqAppTasks", here).read.setting;
  const asked = useMemo(() => boardAsks.flatMap((ask) => ask.put).join("\n"), [boardAsks]);
  const tasks = setting.state === "known" ? setting.held : null;
  // The list as one string: a Board read that changed nothing here redraws nothing.
  const key = useMemo(
    () =>
      tasks === null || mateProjectId === undefined || conversationId === undefined
        ? ""
        : boardPutsHere(
            tasks,
            { mateProjectId, conversationId },
            new Set(asked === "" ? [] : asked.split("\n")),
          )
            .map((put) => `${put.taskId}\t${put.createdAt}\t${put.itemId ?? ""}`)
            .join("\n"),
    [asked, conversationId, mateProjectId, tasks],
  );
  return useMemo(
    () =>
      key === ""
        ? NONE
        : key.split("\n").map((line) => {
            const [taskId = "", createdAt = "", itemId = ""] = line.split("\t");
            return { taskId, createdAt, itemId: itemId === "" ? null : itemId };
          }),
    [key],
  );
}
