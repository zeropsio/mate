/**
 * The composer's task entry as a conversation reads it (`composerTask.ts`): where it may put a task
 * and who may take it, the manual put through HQ (the Board's New task's and Put back in line's
 * too), and the tasks put from the conversation as written.
 */
import { useEffect, useEffectEvent, useMemo, useState } from "react";

import type { TaskWriteAction } from "@t3tools/client-runtime/data";
import type { HqPutTaskRequest, HqTaskPut } from "@t3tools/shared/hqIntake";
import { BOARD_TITLE_MAX } from "@t3tools/shared/hqIntake";

import { briefOfDraft, briefOverBy } from "./boardBrief";
import {
  composerDraftWords,
  saveComposerDrafts,
  useComposerDraftStore,
} from "~/composerDraftStore";
import { randomUUID } from "~/lib/utils";

import {
  boardPutsHere,
  manualTaskPut,
  putBackRequest,
  putBackStanding,
  type BoardPutHere,
  type ComposerTaskChoice,
  type ComposerTaskTaker,
} from "./composerTask";
import { useBoardOffers, useMateFaces } from "./useBoardTasks";
import { useMateBoardPut, useMateRow } from "./useMateRow";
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
 * `null`: Chat alone; `"reading"` while what the person may do there, or the Mate itself, is still
 * read. A chat no task is ever put from (`mateProjectId` `null`) has no answer to wait for:
 * `undefined`.
 */
export function useComposerBoardTask(
  mateProjectId: string | null | undefined,
): ComposerBoardTask | "reading" | null | undefined {
  const app = useMateRow(mateProjectId ?? undefined).application;
  const putFrom = useBoardOffers(app?.id ?? null)?.putFrom;
  const reading = useMateBoardPut(mateProjectId ?? undefined).kind === "reading";
  const faces = useMateFaces();
  return useMemo(() => {
    if (mateProjectId === null) return undefined;
    if (reading) return "reading";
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
  }, [app, mateProjectId, putFrom, faces, reading]);
}

/** Whether conversation `target`'s draft still reads `prompt`; never where no prompt was held. */
export function useDraftStillReads(
  target: Parameters<typeof composerDraftWords>[1],
  prompt: string | undefined,
): boolean {
  return useComposerDraftStore(
    (store) => prompt !== undefined && composerDraftWords(store, target) === prompt,
  );
}

/** What HQ answered a manual task's put. */
export type ManualPutAnswer = HqTaskPut;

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
  readonly take?: HqPutTaskRequest["take"];
  /** Why its pictures cannot go yet (`ComposerPictures.blockReason`). */
  readonly waits: string | null;
  /** How many files, contexts and comments stand beside its text. */
  readonly besidePictures: number;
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
          take: task.take,
          waits: task.waits,
          besidePictures: task.besidePictures,
        }),
      send: (request: HqPutTaskRequest, files: ReadonlyArray<Blob>) => {
        // Its draft is stored first: pressed again after a reload, it is the same put.
        saveComposerDrafts();
        return writes === null ? Promise.resolve(null) : writes.put(card, request, files);
      },
    }),
    [card, put, writes],
  );
}

/**
 * Put back in line on application `appId`'s Board, among its `tasks` as HQ answered them: `press`
 * puts a task that ended stopped or dropped in line again as a new task (`putBackRequest`), through
 * the put New task makes; `writeOf` is that put while it is under way or refused, for the task it
 * was pressed on, and `undefined` for any other. Once the Board holds the task HQ answered it made
 * (`putBackStanding`), `onPut` is told that task's id, once. Each press mints its card
 * (`boardPutRequestId`), kept until then, so a press again while it is under way, after a refusal
 * or a lost answer is the same put and HQ makes one task.
 */
export function usePutBackInLine(
  appId: string | null,
  tasks: ReadonlyArray<{
    readonly id: string;
    readonly title: string;
    readonly brief?: string | undefined;
  }> | null,
) {
  const writes = useBoardTaskWrites(appId);
  const [pressed, setPressed] = useState<{
    readonly taskId: string;
    readonly card: string;
    /** The task HQ answered that the put made; `null` until it answers. */
    readonly made: string | null;
    readonly onPut: (madeId: string) => void;
  } | null>(null);
  const put = useAppTaskPut(appId, pressed?.card ?? "");
  const madeId = pressed?.made ?? null;
  const standing = useMemo(() => putBackStanding(put, madeId), [put, madeId]);
  const made = standing.kind === "made" ? standing.taskId : null;
  const putDone = useEffectEvent((madeId: string) => {
    setPressed(null);
    pressed?.onPut(madeId);
  });
  useEffect(() => {
    if (made !== null) putDone(made);
  }, [made]);
  return useMemo(
    () => ({
      writeOf: (taskId: string): TaskWriteAction | undefined =>
        taskId === pressed?.taskId && standing.kind === "pressed" ? standing.put : undefined,
      press: (taskId: string, onPut: (madeId: string) => void) => {
        const task = tasks?.find((each) => each.id === taskId);
        const request =
          task === undefined
            ? null
            : putBackRequest({ title: task.title, brief: task.brief ?? null });
        if (request === null || writes === null) return;
        const card = pressed?.taskId === taskId ? pressed.card : randomUUID();
        setPressed({ taskId, card, made: pressed?.card === card ? pressed.made : null, onPut });
        void writes.put(card, request).then((answered) => {
          if (answered !== null)
            setPressed((now) => (now?.card === card ? { ...now, made: answered.taskId } : now));
        });
      },
    }),
    [pressed, standing, tasks, writes],
  );
}

const NONE: ReadonlyArray<BoardPutHere> = [];

/**
 * The tasks the person put from conversation `conversationId` of Mate `mateProjectId` as written,
 * from application `appId`'s Board (the read opening the Mate makes already): each one's trace
 * card. A task a board ask of the conversation put (`boardAsks`' `put`) is that ask's card. Those
 * are the asks of the turns loaded so far: a put naming no item stands nowhere until every turn is
 * (`placeAttached`). None while the Board is not read, or where there is no application (`appId`
 * `null`).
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
