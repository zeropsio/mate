/**
 * The Board's doors in the web client: what the person may do on an application's Board
 * (`boardOffers`), **Take** — HQ's take, then the task's brief sent as them into their own Mate's
 * main conversation, linked to the task (`takenBriefTurn`): a person's Mate is one long
 * conversation that takes task after task; a taken task none of the Mate's conversations carries
 * (`strandedTakesAtom`), with its way to open it; and the ways back to the conversation a task was
 * put from.
 */
import {
  boardOffers,
  hqPicture,
  hqMateOverviewAtom,
  pictureOwner,
  mateTakenTasksAtom,
  putChatOf,
  readsOfState,
  type BoardOffers,
} from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  assignCandidateMateTints,
  mateShapeOf,
  projectNameInApp,
  strandedTakes,
  takeLandsIn,
  takeMainOf,
  takenBriefOf,
  takenBriefTurn,
  type TakenBrief,
} from "@t3tools/client-runtime/zerops";
import type { StartThreadTurnInput } from "@t3tools/client-runtime/operations";
import { findCandidate, heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { EnvironmentId, type ChatAttachment, type ThreadId } from "@t3tools/contracts";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { briefForAgent, briefPictures, type TaskPicture } from "@t3tools/shared/taskPictures";
import { useRouter } from "@tanstack/react-router";
import * as Option from "effect/Option";
import { Atom } from "effect/reactivity";
import { useCallback, useMemo, useSyncExternalStore } from "react";

import { type ComposerImageAttachment, useComposerDraftStore } from "../composerDraftStore";
import {
  awaitAttachmentUploads,
  getUploadedAttachments,
  releaseAttachmentUploads,
  startAttachmentUpload,
} from "../lib/attachmentUploadQueue";
import { REQUESTED_SEND_WAIT_MS, sendOutcomeOf } from "../hooks/useComposerSendRequests";
import { useNewThreadHandler } from "../hooks/useHandleNewThread";
import { newCommandId, newMessageId, randomUUID } from "../lib/utils";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { environmentProjects } from "../state/projects";
import { environmentServerConfigsAtom } from "../state/server";
import { environmentShell } from "../state/shell";
import { environmentThreadShells, threadEnvironment } from "../state/threads";
import { hqPlacementsAtom } from "../state/zerops";
import { buildThreadRouteParams } from "../threadRoutes";
import { useAccountOrgId, useAccountStoreForAdapters, useProjection } from "./accountData";
import { useMateCommand } from "./accountEnvironments";
import { useOpenMate } from "./useOpenMate";
import { useHqPictureSource } from "./useProjectedHqPicture";
import { useAppTaskSource, useBoardTaskWrites } from "./useTaskSourceSettings";
import { useZeropsCandidates, useZeropsDetailCandidates } from "./useZeropsCandidates";

const NO_OFFERS = Atom.make<BoardOffers | undefined>(undefined);

function useAppKey(appId: string | null) {
  const orgId = useAccountOrgId();
  return useMemo(
    () => (orgId === null || appId === null ? null : { orgId, appId }),
    [orgId, appId],
  );
}

/** What the person may do on application `appId`'s Board; `undefined` until Zerops is read. */
export function useBoardOffers(appId: string | null): BoardOffers | undefined {
  return useProjection(boardOffers, useAppKey(appId), NO_OFFERS);
}

/**
 * The Takes whose conversation this tab is opening, by task: the press under way, said on its row
 * and in its Mate's conversation, so neither offers to open it a second time meanwhile. The tab's
 * own and never kept: whether a taken task's conversation opened is the data's (`strandedTakesAtom`).
 */
let openings: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();
function setOpening(taskId: string, on: boolean): void {
  const next = new Set(openings);
  if (on) next.add(taskId);
  else next.delete(taskId);
  openings = next;
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The Takes this tab is opening a conversation for, by task. */
export function useTakeOpenings(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, () => openings);
}

/** A task the reader took for one of their Mates that none of that Mate's conversations carries. */
export interface StrandedTake {
  readonly taskId: string;
  readonly title: string;
  readonly mateProjectId: string;
  readonly environmentId: EnvironmentId;
  /** The application whose Board it is on: its record (the brief, its source) is read there. */
  readonly appId: string;
}

const NO_STRANDED: ReadonlyArray<StrandedTake> = [];
const strandedKey = (takes: ReadonlyArray<StrandedTake>) =>
  takes.map((take) => `${take.taskId}\n${take.environmentId}\n${take.title}`).join("\n");

/**
 * Every task the reader's Mates hold taken (HQ's navigation, `taken`) that none of the Mate's
 * conversations carries, as `strandedTakes` decides it over the Mate's rows this page's own socket
 * holds: the Board row and the Mate's conversation offer **Open its conversation** from it, on
 * every tab and device, a reload included.
 */
export const strandedTakesAtom = Atom.make((get): ReadonlyArray<StrandedTake> => {
  const placements = get(hqPlacementsAtom);
  if (placements === null) return NO_STRANDED;
  const stranded: StrandedTake[] = [];
  for (const [projectId, placement] of placements) {
    const taken = placement.mate?.taken;
    const appId = placement.appId;
    if (taken === undefined || taken.length === 0 || appId == null) continue;
    const at = get(hqMateOverviewAtom(projectId))?.identity?.environmentId;
    if (at === undefined) continue;
    const environmentId = EnvironmentId.make(at);
    const conversations = {
      listed: get(environmentShell.threadsListedAtom(environmentId)),
      namesTaken:
        get(environmentServerConfigsAtom).get(environmentId)?.environment.capabilities
          .conversationTakenTasks === true,
      carried: get(mateTakenTasksAtom(environmentId)).map((each) => each.taskId),
    };
    for (const task of strandedTakes(taken, conversations))
      stranded.push({
        taskId: task.id,
        title: task.title,
        mateProjectId: projectId,
        environmentId,
        appId,
      });
  }
  return stranded.length === 0 ? NO_STRANDED : stranded;
}).pipe(
  Atom.withEquality(
    (a: ReadonlyArray<StrandedTake>, b: ReadonlyArray<StrandedTake>) =>
      strandedKey(a) === strandedKey(b),
  ),
  Atom.withLabel("zerops:stranded-takes"),
);

/** The conversation a task the reader took was taken into, in their Mate's environment. */
export interface TakenTaskConversation {
  readonly environmentId: EnvironmentId;
  readonly conversationId: string;
}

const NO_TAKEN: ReadonlyMap<string, TakenTaskConversation> = new Map();

/**
 * Each task the reader's Mates hold taken (HQ's navigation, `taken`) whose conversation one of the
 * Mate's rows this page's own socket holds carries (`mateTakenTasksAtom`), by the task: where its
 * conversation opens. A taken task none carries, or whose Mate this page is not linked to, has none.
 */
export const takenConversationsAtom = Atom.make(
  (get): ReadonlyMap<string, TakenTaskConversation> => {
    const placements = get(hqPlacementsAtom);
    if (placements === null) return NO_TAKEN;
    const found = new Map<string, TakenTaskConversation>();
    for (const [projectId, placement] of placements) {
      const taken = placement.mate?.taken;
      if (taken === undefined || taken.length === 0) continue;
      const at = get(hqMateOverviewAtom(projectId))?.identity?.environmentId;
      if (at === undefined) continue;
      const environmentId = EnvironmentId.make(at);
      for (const carried of get(mateTakenTasksAtom(environmentId)))
        found.set(carried.taskId, {
          environmentId,
          conversationId: carried.conversationId,
        });
    }
    return found.size === 0 ? NO_TAKEN : found;
  },
).pipe(
  Atom.withEquality(
    (
      a: ReadonlyMap<string, TakenTaskConversation>,
      b: ReadonlyMap<string, TakenTaskConversation>,
    ) =>
      a.size === b.size &&
      [...a].every(([taskId, at]) => {
        const other = b.get(taskId);
        return (
          other?.environmentId === at.environmentId && other.conversationId === at.conversationId
        );
      }),
  ),
  Atom.withLabel("zerops:taken-conversations"),
);

/** How long a Take may take to open its conversation before it is left stranded (`strandedTakes`). */
const OPEN_WAIT_MS = REQUESTED_SEND_WAIT_MS;

/**
 * The first answer `pick` finds in `atom` as it is read, or `null` once `deadline` passes: a wait on
 * the read itself (a subscription), never a sleep or a poll.
 */
function untilRead<A, B>(
  atom: Atom.Atom<A>,
  pick: (value: A) => B | undefined,
  deadline: number,
): Promise<B | null> {
  return new Promise((resolve) => {
    let settled = false;
    let release: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = (value: B | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      release?.();
      resolve(value);
    };
    timer = setTimeout(() => settle(null), Math.max(0, deadline - Date.now()));
    release = appAtomRegistry.subscribe(
      atom,
      (value) => {
        const found = pick(value);
        if (found !== undefined) settle(found);
      },
      { immediate: true },
    );
    // `immediate` may settle inside `subscribe`, before `release` exists.
    if (settled) release();
  });
}

type NewThread = ReturnType<typeof useNewThreadHandler>;

/** How a Take reaches its Mate's conversation: a new one where it has none, or one it has. */
interface TakeDoors {
  readonly handleNewThread: NewThread;
  /** Sends a turn into a conversation of the Mate on `environmentId`; whether its server took it. */
  readonly send: (environmentId: EnvironmentId, input: StartThreadTurnInput) => Promise<boolean>;
  /** Shows a conversation of the Mate at the card of task `taskId` (`?task=`). */
  readonly show: (environmentId: EnvironmentId, conversationId: string, taskId: string) => void;
  /** A picture the brief names, read from HQ as the person by `deadline`; `null`: it was not. */
  readonly readPicture: (picture: TaskPicture, deadline: number) => Promise<Blob | null>;
}

/** Resolves at `deadline`: a wait that has one ends there whatever it waits on. */
const until = (deadline: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, deadline - Date.now())));

/**
 * Brief `brief` as the Take sends it to the Mate on `environmentId` (`takenBriefOf`): each picture
 * it names read from HQ as the person and handed to the Mate's server the way the composer hands
 * a message's pictures over, all by `deadline`; one not read or not handed over by then goes as
 * the line saying so, never holding the brief back. `release` lets the handed copies go once the
 * turn is answered. A server that takes no uploads is handed none.
 */
async function takenBriefWithPictures(
  brief: string,
  environmentId: EnvironmentId,
  uploads: boolean,
  readPicture: TakeDoors["readPicture"],
  deadline: number,
): Promise<{ readonly brief: TakenBrief; readonly release: () => void }> {
  const named = briefPictures(brief);
  if (named.length === 0 || !uploads)
    return {
      brief: takenBriefOf(
        brief,
        named.map(() => null),
      ),
      release: () => {},
    };
  const images = await Promise.all(
    named.map(async (picture, index): Promise<ComposerImageAttachment | null> => {
      const blob = await readPicture(picture, deadline);
      if (blob === null) return null;
      const name = `picture-${String(index + 1)}.${blob.type.split("/")[1] ?? "png"}`;
      const image: ComposerImageAttachment = {
        type: "image",
        id: randomUUID(),
        name,
        mimeType: blob.type,
        sizeBytes: blob.size,
        previewUrl: "",
        file: new File([blob], name, { type: blob.type }),
      };
      startAttachmentUpload({ environmentId, image });
      return image;
    }),
  );
  const handed = images.filter((image): image is ComposerImageAttachment => image !== null);
  await Promise.race([awaitAttachmentUploads(handed.map((image) => image.id)), until(deadline)]);
  const given = images.map(
    (image): ChatAttachment | null =>
      (image === null ? null : getUploadedAttachments({ environmentId, images: [image] })?.[0]) ??
      null,
  );
  return {
    brief: takenBriefOf(brief, given),
    release: () => releaseAttachmentUploads(handed),
  };
}

/** The task as its brief carries it; `null` where HQ named no source. */
const takenOf = (task: HqAppTask) =>
  task.source === undefined ? null : { taskId: task.id, source: task.source };

/**
 * The main conversation of the Mate in `environmentId` as a Take reads it (`takeMainOf`): its
 * conversations listed whole and its shell arrived, both held while the Take waits on it. Read
 * once off the registry instead, a Board page that never opened the Mate holds no shell for it,
 * and every Take opens a new conversation.
 */
const takeMainAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.make((get) =>
    takeMainOf({
      listed: get(environmentShell.threadsListedAtom(environmentId)),
      shellArrived: Option.isSome(get(environmentShell.stateValueAtom(environmentId)).snapshot),
      conversations: get(environmentThreadShells.threadShellsAtom).filter(
        (thread) => thread.environmentId === environmentId,
      ),
    }),
  ).pipe(Atom.withLabel(`take-main:${environmentId}`)),
);

/**
 * Sends taken task `task`'s brief into its Mate's main conversation once `reach` has the Mate
 * (where this page is linked to it, at once; else through its door), carrying the task
 * (`takenBriefTurn`), and shows that conversation at the task's card. The press sends it to the
 * Mate's server itself, whatever the Mate is doing: its engine holds the brief behind a turn under
 * way and starts it when that turn ends, so nothing waits on the conversation's page staying open.
 * A Mate with no conversation yet, or on a server from before a brief went into a conversation
 * under way (`takeLandsIn`), gets a new conversation for the task, which its own composer, shown at
 * once, starts with the brief. Each step waits on its read within one bound: the Mate's server
 * config, its conversations listed whole with its shell arrived (`takeMainAtom`, so the main one is
 * the one every surface opens),
 * the brief taken by the conversation, then its row listing the task, so the press ends only once
 * the data says the task is in it. Where any step does not come, the task is left stranded, and the
 * Mate's conversations and the Board say so from the data (`strandedTakesAtom`); one press at a
 * time per task.
 */
async function openTaken(
  task: HqAppTask,
  reach: (deadline: number) => Promise<EnvironmentId | null>,
  doors: TakeDoors,
): Promise<void> {
  const taken = takenOf(task);
  if (taken === null || openings.has(task.id)) return;
  setOpening(task.id, true);
  try {
    const deadline = Date.now() + OPEN_WAIT_MS;
    const environmentId = await reach(deadline);
    if (environmentId === null) return;
    const capabilities = await untilRead(
      environmentServerConfigsAtom,
      (configs) => configs.get(environmentId)?.environment.capabilities,
      deadline,
    );
    if (capabilities === null) return;
    const takesIntoMain = capabilities.conversationTakenTasks === true;
    // Its conversations read whole while held here, so the main one is the one every surface opens.
    const read = takesIntoMain
      ? await untilRead(takeMainAtom(environmentId), (found) => found, deadline)
      : undefined;
    if (read === null) return;
    const main = read?.main;
    const landing = takeLandsIn(takesIntoMain, main);
    const brief = task.brief ?? task.title;
    let conversationId: string;
    if (landing.kind === "main" && main !== undefined) {
      conversationId = main.id;
      const withPictures = await takenBriefWithPictures(
        brief,
        environmentId,
        capabilities.attachmentUploads === true,
        doors.readPicture,
        deadline,
      );
      const sent = doors.send(
        environmentId,
        takenBriefTurn(main, withPictures.brief, taken, newMessageId(), new Date().toISOString()),
      );
      doors.show(environmentId, conversationId, task.id);
      const went = await sent;
      withPictures.release();
      if (!went) return;
    } else {
      const projectId = await untilRead(
        environmentProjects.projectsAtom,
        (projects) => projects.find((entry) => entry.environmentId === environmentId)?.id,
        deadline,
      );
      if (projectId === null) return;
      const opened = await doors.handleNewThread(scopeProjectRef(environmentId, projectId), {
        fresh: true,
      });
      if (opened === null) return;
      conversationId = opened.threadId;
      // A new conversation is a draft only its composer starts; it is already shown.
      const messageId = newMessageId();
      const outcome = sendOutcomeOf(messageId);
      // Its composer starts with the brief's words, each picture said where it stood: this send
      // carries none (`takenBriefWithPictures` is the main conversation's).
      const words = briefForAgent(brief, () => "unread");
      useComposerDraftStore.getState().requestSend(opened.draftId, words, {
        commandId: newCommandId(),
        messageId,
        taken,
      });
      if ((await outcome).kind !== "sent") return;
    }
    // Only a server that names each row's taken tasks says the task is in it: on an older one the
    // press ends with the send's answer.
    if (!takesIntoMain) return;
    // Its row comes on the Mate's own stream after the send's answer: until then it is opening.
    await untilRead(
      mateTakenTasksAtom(environmentId),
      (carried) =>
        carried.some((each) => each.taskId === task.id && each.conversationId === conversationId)
          ? true
          : undefined,
      Date.now() + OPEN_WAIT_MS,
    );
  } finally {
    setOpening(task.id, false);
  }
}

/** The doors a Take goes through from this page (`TakeDoors`). */
function useTakeDoors(): TakeDoors {
  const handleNewThread = useNewThreadHandler();
  const pictures = useHqPictureSource();
  const startTurn = useMateCommand(threadEnvironment.startTurn, { reportFailure: false });
  const router = useRouter();
  return useMemo(
    () => ({
      handleNewThread,
      send: async (environmentId, input) =>
        (await startTurn({ environmentId, input }))._tag === "Success",
      show: (environmentId, conversationId, taskId) => {
        void router.navigate({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(scopeThreadRef(environmentId, conversationId as ThreadId)),
          search: { task: taskId },
        });
      },
      readPicture: async (picture, deadline) => {
        if (pictures === undefined) return null;
        const key = pictures.keyOf(picture);
        // Held while it is read, as a brief on screen holds it; let go once it is in hand.
        const release = pictures.demand(pictureOwner(key.link));
        const read = await untilRead(
          pictures.data.project(hqPicture, key),
          (state) =>
            state.kind === "read" ? state.blob : state.kind === "failed" ? false : undefined,
          deadline,
        );
        release();
        return read === false ? null : read;
      },
    }),
    [handleNewThread, pictures, router, startTurn],
  );
}

/**
 * **Take**: HQ takes the task for the person's Mate `mateProjectId`, then its brief goes into the
 * Mate's main conversation (`openTaken`). HQ's refusal stands on the task's row (`appTaskWrites`);
 * a brief that did not go leaves the task stranded (`strandedTakesAtom`), and **Open its
 * conversation** (`open`) sends it again under the same task, never taking it twice.
 */
export function useTakeTask(appId: string | null) {
  const writes = useBoardTaskWrites(appId);
  const { listing } = useZeropsDetailCandidates();
  const openMate = useOpenMate();
  const doors = useTakeDoors();
  const open = useCallback(
    (task: HqAppTask, mateProjectId: string) =>
      openTaken(
        task,
        (deadline) => {
          const lookup = findCandidate(listing, (row) => row.project.id === mateProjectId);
          const linked = lookup.kind === "found" ? lookup.row.environmentId : undefined;
          if (linked !== undefined) return Promise.resolve(linked);
          // Its door connects it first, and tells which environment it opened in.
          return new Promise((resolve) => {
            const timer = setTimeout(() => resolve(null), Math.max(0, deadline - Date.now()));
            const kind = openMate(
              lookup.kind === "found" ? lookup.row : { projectId: mateProjectId },
              (opened) => {
                clearTimeout(timer);
                resolve(opened.environmentId);
              },
            );
            if (kind === "going") {
              clearTimeout(timer);
              resolve(null);
            }
          });
        },
        doors,
      ),
    [doors, listing, openMate],
  );
  const take = useCallback(
    async (taskId: string, mateProjectId: string) => {
      const task = await writes?.take(taskId, mateProjectId);
      if (task == null) return;
      await open(task, mateProjectId);
    },
    [open, writes],
  );
  return { take, open };
}

/** A stranded Take in the Mate's conversation: its words, and its Open its conversation. */
export interface StrandedTakeHere {
  readonly taskId: string;
  readonly title: string;
  /** This tab is opening its conversation now. */
  readonly opening: boolean;
  /** Opens its conversation; `null` while its Board record (its brief) is not read. */
  readonly open: (() => void) | null;
}

const NOTHING_HERE: ReadonlyArray<StrandedTakeHere> = [];

/**
 * The reader's stranded Takes in the Mate of `environmentId` (`strandedTakesAtom`), said where they
 * land for that Mate — its conversations — each with **Open its conversation**, which sends its
 * brief into the Mate's main conversation under the same task; its Board is read for the task's brief only while one is stranded.
 */
export function useStrandedTakesHere(
  environmentId: EnvironmentId,
): ReadonlyArray<StrandedTakeHere> {
  const all = useAtomValue(strandedTakesAtom);
  const here = useMemo(
    () => all.filter((take) => take.environmentId === environmentId),
    [all, environmentId],
  );
  const board = useAppTaskSource("hqAppTasks", here[0]?.appId ?? null);
  const setting = board.read.setting;
  const held = setting.state === "known" ? setting.held : null;
  const pressing = useTakeOpenings();
  const doors = useTakeDoors();
  return useMemo(() => {
    if (here.length === 0) return NOTHING_HERE;
    return here.map((take) => {
      const task = held?.find((each) => each.id === take.taskId);
      return {
        taskId: take.taskId,
        title: take.title,
        opening: pressing.has(take.taskId),
        open:
          task === undefined || task.source === undefined
            ? null
            : () => {
                void openTaken(task, () => Promise.resolve(environmentId), doors);
              },
      };
    });
  }, [doors, environmentId, held, here, pressing]);
}

/**
 * Opens the conversation a task was put from: where this page is linked to its Mate, that
 * conversation; else the Mate, through its door.
 */
export function useOpenTaskConversation() {
  const router = useRouter();
  const { listing } = useZeropsDetailCandidates();
  const openMate = useOpenMate();
  return useCallback(
    (conversation: { readonly mateProjectId: string; readonly conversationId: string }) => {
      const lookup = findCandidate(listing, (row) => row.project.id === conversation.mateProjectId);
      const environmentId = lookup.kind === "found" ? lookup.row.environmentId : undefined;
      if (environmentId === undefined) {
        openMate(lookup.kind === "found" ? lookup.row : { projectId: conversation.mateProjectId });
        return;
      }
      void router.navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(
          scopeThreadRef(environmentId, conversation.conversationId as ThreadId),
        ),
      });
    },
    [listing, openMate, router],
  );
}

/** A Mate's face as the Board draws it: its name, colour and shape. */
export interface BoardFace {
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId | undefined;
}

/**
 * Each Mate the reader's list holds, by its project: its name and face — what the Board names a
 * person's Mate by, and whether a task's chat opens for them.
 */
export function useMateFaces(): ReadonlyMap<string, BoardFace> {
  const { listing } = useZeropsCandidates();
  const rows = useMemo(() => heldCandidates(listing).rows, [listing]);
  return useMemo(() => {
    const tints = assignCandidateMateTints(rows);
    return new Map(
      rows.map((candidate) => {
        const tint = tints.get(candidate.project.id) ?? "slate";
        return [
          candidate.project.id,
          {
            name: projectNameInApp(candidate.project),
            tint,
            shape: mateShapeOf(candidate.project, tint),
          },
        ] as const;
      }),
    );
  }, [rows]);
}

/**
 * The task whose answer field the Board focuses as its panel opens: asked by a press that opens
 * the task to answer it, taken by the first panel that draws it. The tab's own, never kept.
 */
let answerOnArrival: string | null = null;

/** Asks the panel of `taskId`, opened next, to focus its answer field. */
export function askAnswerOnArrival(taskId: string): void {
  answerOnArrival = taskId;
}

/** Whether the Board's panel of `taskId` takes the focus an opening press asked for it, once. */
export function takeAnswerOnArrival(taskId: string): boolean {
  if (answerOnArrival !== taskId) return false;
  answerOnArrival = null;
  return true;
}

/**
 * Where the person who put a task on the Board answers its question: their own card in the chat they
 * put it from, where the Board read says which; else the application's Board, on its page, that
 * task's panel open with its answer field focused (a task put on the Board itself is answered there).
 * The task is named with the Mate that holds it, or with its application where no listed Mate does.
 */
export function useAnswerPutTask() {
  const store = useAccountStoreForAdapters();
  const orgId = useAccountOrgId();
  const placements = useAtomValue(hqPlacementsAtom);
  const openConversation = useOpenTaskConversation();
  const router = useRouter();
  return useCallback(
    (
      task: { readonly taskId: string } & (
        | { readonly projectId: string }
        | { readonly appId: string }
      ),
    ) => {
      const appId = "appId" in task ? task.appId : (placements?.get(task.projectId)?.appId ?? null);
      if (appId === null || orgId === null) return;
      const chat =
        store === null
          ? null
          : putChatOf(readsOfState(store.state()), { orgId, appId }, task.taskId);
      if (chat !== null) return openConversation(chat);
      askAnswerOnArrival(task.taskId);
      void router.navigate({
        to: "/group/$groupId/board",
        params: { groupId: appId },
        search: { task: task.taskId },
      });
    },
    [openConversation, orgId, placements, router, store],
  );
}
