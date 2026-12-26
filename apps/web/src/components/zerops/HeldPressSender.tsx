/**
 * Sends what the person pressed Send on while its Mate was asleep, when they are on another page:
 * the open composer lets its own go (`ChatComposer`), and this one whose composer is not there.
 * Mounted with the app's layout. It goes once, under the ids of the press, wherever it goes from.
 */
import { useAtomValue } from "@effect/atom-react";
import { parseScopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";
import type { ModelSelection, ScopedThreadRef } from "@t3tools/contracts";
import { applyClaudePromptEffortPrefix } from "@t3tools/shared/model";
import { IMAGE_ONLY_BOOTSTRAP_PROMPT } from "@t3tools/shared/userAsk";
import { useCallback, useEffect, useState } from "react";

import { useProjects, useThreadShells } from "~/state/entities";
import { environmentShell } from "~/state/shell";
import { threadEnvironment } from "~/state/threads";
import { DEFAULT_INTERACTION_MODE } from "~/types";
import { DraftId } from "~/composerDraftId";
import { finalizePromotedDraftThreadByRef, useComposerDraftStore } from "~/composerDraftStore";
import {
  awaitAttachmentUploads,
  getUploadedAttachments,
  releaseAttachmentUploads,
  retryFailedAttachmentUploads,
  startAttachmentUpload,
  startFileUpload,
} from "~/lib/attachmentUploadQueue";
import { materializePicturePrompt } from "~/lib/composerPictures";
import { noticeDoor } from "~/lib/notices";
import { useMateCommand, useMateHeld } from "~/zerops/accountEnvironments";
import { sendUnanswered } from "~/zerops/sendRefusal";
import { useComposersOnScreen } from "~/zerops/heldPress";
import { HELD_PRESS_KEPT_MS, type PressedAhead } from "~/zerops/heldPressRecord";
import { useMateReadOnly } from "~/zerops/useMateReadOnly";
import { useMateWrite } from "~/zerops/useMateWrite";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { useOpenMate } from "~/zerops/useOpenMate";
import { useZeropsMate } from "~/zerops/useZeropsMates";

import { resolveThreadMetadataUpdateForNextTurn } from "../ChatView.logic";
import { conversationTitle } from "../chat/conversationTitle";
import { heldPressGoesAlone, heldPressStep } from "./heldPress.logic";

type Draft = NonNullable<
  ReturnType<ReturnType<typeof useComposerDraftStore.getState>["getComposerDraft"]>
>;
type Attachments = NonNullable<ReturnType<typeof getUploadedAttachments>>;
type Outgoing = {
  readonly modelSelection: ModelSelection;
  readonly press: PressedAhead;
  readonly draft: Draft;
  readonly text: string;
} & {
  readonly attachments: Attachments;
};

export function HeldPressSender() {
  const drafts = useComposerDraftStore((state) => state.draftsByThreadKey);
  const onScreen = useComposersOnScreen((state) => state.keys);
  // One on its way has left its draft: its sender stays until the Mate answered.
  const [going, setGoing] = useState<readonly string[]>([]);
  const goes = useCallback(
    (key: string, on: boolean) =>
      setGoing((keys) => (on ? [...keys, key] : keys.filter((entry) => entry !== key))),
    [],
  );
  const held = Object.keys(drafts).filter((key) => {
    const press = drafts[key]?.heldPress;
    return press !== undefined && press.settingsKey === null && !onScreen.includes(key);
  });
  return [...new Set([...held, ...going])].map((key) => (
    <HeldPressOf key={key} draftKey={key} goes={goes} />
  ));
}

function HeldPressOf(props: {
  readonly draftKey: string;
  readonly goes: (key: string, on: boolean) => void;
}) {
  const session = useComposerDraftStore((state) =>
    state.getDraftSession(DraftId.make(props.draftKey)),
  );
  const thread = parseScopedThreadKey(props.draftKey);
  if (session !== null) return <HeldFirstWords {...props} />;
  return thread === null ? null : <HeldWordsOf {...props} thread={thread} />;
}

/** What both share: the wait's end, the files, the words leaving the box and what came of them. */
function useHeldPressAway(input: {
  readonly draftKey: string;
  readonly target: ScopedThreadRef | DraftId;
  readonly thread: ScopedThreadRef;
  readonly name: string;
  readonly projectId: string | undefined;
  readonly live: boolean;
  readonly begunElsewhere: boolean;
  /** The conversation itself takes a message now: no question stands in it. */
  readonly takes: boolean;
  /** The model of a conversation that stands, for a press made before the browser knew any. */
  readonly standingModel: ModelSelection | null;
  readonly lastRead: Parameters<typeof savedOf>[2];
  readonly goes: (key: string, on: boolean) => void;
  readonly send: (outgoing: Outgoing) => Promise<AtomCommandResult<unknown, unknown>>;
  readonly onSent?: () => void;
}): void {
  const draft = useComposerDraftStore((state) => state.draftsByThreadKey[input.draftKey]);
  const readOnly = useMateReadOnly(input.thread.environmentId);
  const nowMs = useSecondsNowMs(true);
  const openMate = useOpenMate();
  /** Under way, or its answer was lost: then it goes again from its conversation, under its ids. */
  const [tried, setTried] = useState<"going" | "unanswered" | null>(null);

  const press = draft?.heldPress;
  const step =
    press === undefined || draft === undefined || tried === "going"
      ? "wait"
      : heldPressStep({
          pressedAt: press.at,
          nowMs,
          keptMs: HELD_PRESS_KEPT_MS,
          goesAlone:
            tried === null &&
            input.takes &&
            !readOnly &&
            // What the words are aimed at stands only on its own page.
            useComposerDraftStore.getState().getComposerAim(input.target) === undefined &&
            (press.model !== null || input.standingModel !== null) &&
            heldPressGoesAlone(draft),
          live: input.live,
          begunElsewhere: input.begunElsewhere,
        });

  const say = (type: "success" | "error", title: string, description?: string) => {
    const { projectId } = input;
    noticeDoor.add(
      noticeDoor.stacked({
        type,
        title,
        ...(description === undefined ? {} : { description }),
        timeout: type === "success" ? 5_000 : 0,
        ...(projectId === undefined
          ? {}
          : { actionProps: { children: "Open", onClick: () => openMate({ projectId }) } }),
        data: { hideCopyButton: true },
      }),
    );
  };
  const kept = () =>
    tried === "unanswered"
      ? say("error", `${input.name} may have your words`, "Its answer was lost.")
      : say("error", `Not sent to ${input.name}`, "Your words wait in its composer.");

  const send = async (pressed: PressedAhead, asPressed: Draft) => {
    const store = useComposerDraftStore.getState;
    const { environmentId } = input.thread;
    const { images, files } = asPressed;
    for (const image of images) startAttachmentUpload({ environmentId, image });
    for (const file of files) startFileUpload({ environmentId, file });
    await awaitAttachmentUploads([...images, ...files].map(({ id }) => id));
    // Taken back, changed or taken over by its own composer while its files went up.
    const now = store().draftsByThreadKey[input.draftKey];
    if (now?.heldPress !== pressed || useComposersOnScreen.getState().keys.includes(input.draftKey))
      return;
    const attachments = getUploadedAttachments({ environmentId, images, files });
    if (attachments === null) {
      // The link went while its files did: they go again, until one cannot.
      if (retryFailedAttachmentUploads({ environmentId, images, files })) {
        await new Promise((resolve) => setTimeout(resolve, 1_000));
        return;
      }
      store().setHeldPress(input.target, null);
      return kept();
    }
    const words = materializePicturePrompt(now.prompt, images, files);
    const text = applyClaudePromptEffortPrefix(
      words.trim() === "" ? IMAGE_ONLY_BOOTSTRAP_PROMPT : words,
      pressed.model?.promptEffort ?? null,
    );
    store().clearComposerContent(input.target, savedOf(now, pressed, input.lastRead));
    const result = await input.send({
      modelSelection: (pressed.model?.selection ?? input.standingModel)!,
      press: pressed,
      draft: now,
      text,
      attachments,
    });
    if (result._tag === "Success") {
      store().settleComposerSend(input.thread, pressed.messageId, "accepted");
      releaseAttachmentUploads(images);
      releaseAttachmentUploads(files);
      input.onSent?.();
      return say("success", `Sent to ${input.name}`);
    }
    store().settleComposerSend(input.thread, pressed.messageId, "restore");
    if (isAtomCommandInterrupted(result) || sendUnanswered(squashAtomCommandFailure(result))) {
      setTried("unanswered");
      store().setHeldPress(input.target, pressed);
      return;
    }
    kept();
  };

  useEffect(() => {
    if (press === undefined || draft === undefined) return;
    if (step === "late" || step === "elsewhere") {
      useComposerDraftStore.getState().setHeldPress(input.target, null);
      kept();
    } else if (step === "send") {
      setTried("going");
      input.goes(input.draftKey, true);
      void send(press, draft).finally(() => {
        setTried((now) => (now === "going" ? null : now));
        input.goes(input.draftKey, false);
      });
    }
  });
}

function savedOf(
  draft: Draft,
  press: PressedAhead,
  lastRead: NonNullable<Draft["pendingSends"]>[number]["precedingMessageId"],
) {
  return {
    messageId: press.messageId,
    precedingMessageId: lastRead,
    content: {
      prompt: draft.prompt,
      images: draft.images,
      persistedAttachments: draft.persistedAttachments,
      nonPersistedImageIds: draft.nonPersistedImageIds,
      files: draft.files,
      terminalContexts: draft.terminalContexts,
      reviewComments: draft.reviewComments,
    },
  };
}

const titleOf = (draft: Draft) =>
  conversationTitle(
    draft.prompt.trim() || (draft.images[0] ?? draft.files[0])?.name || "New thread",
  );

/** Into the conversation it was written in. */
function HeldWordsOf(props: {
  readonly draftKey: string;
  readonly thread: ScopedThreadRef;
  readonly goes: (key: string, on: boolean) => void;
}) {
  const { environmentId, threadId } = props.thread;
  const at = useZeropsMate(environmentId);
  const name = at.kind === "mate" ? at.mate.name : "your Mate";
  const updateMetadata = useMateCommand(threadEnvironment.updateMetadata, { reportFailure: false });
  const { detail, shell, live, requests, sendPressed } = useMateWrite(
    environmentId,
    threadId,
    name,
  );
  useHeldPressAway({
    ...props,
    target: props.thread,
    name,
    projectId: at.kind === "mate" ? at.mate.projectId : undefined,
    live: live && detail !== undefined && shell !== undefined,
    begunElsewhere: false,
    takes:
      shell?.crew == null && requests.approvals.length === 0 && requests.userInputs.length === 0,
    standingModel: shell?.modelSelection ?? null,
    lastRead: detail?.messages.findLast(({ turnId }) => turnId !== null)?.id ?? null,
    send: async ({ modelSelection: next, press, draft, text, attachments }) => {
      const current = shell!;
      // The first words name the conversation, as its own composer has them do.
      if (detail!.messages.length === 0) {
        const named = await updateMetadata({
          environmentId,
          input: { threadId, title: titleOf(draft) },
        });
        if (named._tag === "Failure") return named;
      }
      const { modelSelection } =
        resolveThreadMetadataUpdateForNextTurn({
          currentModelSelection: current.modelSelection,
          nextModelSelection: next,
          currentBranch: null,
        }) ?? {};
      const runtimeMode = draft.runtimeMode ?? current.runtimeMode;
      const changed = {
        ...(modelSelection === undefined ? {} : { modelSelection }),
        ...(runtimeMode === current.runtimeMode ? {} : { runtimeMode }),
      };
      return sendPressed({
        commandId: press.commandId,
        messageId: press.messageId,
        text,
        attachments,
        modelSelection: next,
        runtimeMode,
        ...(Object.keys(changed).length === 0 ? {} : { changed }),
      });
    },
  });
  return null;
}

/** The first words of a Mate that has no conversation: they begin it. */
function HeldFirstWords(props: {
  readonly draftKey: string;
  readonly goes: (key: string, on: boolean) => void;
}) {
  const draftId = DraftId.make(props.draftKey);
  // Kept as first read: accepted, the draft is gone before its sender.
  const [session] = useState(() => useComposerDraftStore.getState().getDraftSession(draftId)!);
  const { environmentId, threadId } = session;
  const thread = scopeThreadRef(environmentId, threadId);
  useMateHeld(environmentId);
  const at = useZeropsMate(environmentId);
  const listed = useAtomValue(environmentShell.threadsListedAtom(environmentId));
  const shells = useThreadShells().filter((shell) => shell.environmentId === environmentId);
  const project = useProjects().find((entry) => entry.environmentId === environmentId);
  const startTurn = useMateCommand(threadEnvironment.startTurn, { reportFailure: false });
  useHeldPressAway({
    ...props,
    target: draftId,
    thread,
    name: at.kind === "mate" ? at.mate.name : "your Mate",
    projectId: at.kind === "mate" ? at.mate.projectId : undefined,
    live: listed && project !== undefined,
    begunElsewhere: shells.some((shell) => shell.id !== threadId && shell.crew == null),
    takes: true,
    standingModel: null,
    lastRead: null,
    send: ({ modelSelection, press, draft, text, attachments }) => {
      const runtimeMode = draft.runtimeMode ?? session.runtimeMode;
      const title = titleOf(draft);
      return startTurn({
        environmentId,
        input: {
          commandId: press.commandId,
          threadId,
          message: { messageId: press.messageId, role: "user", text, attachments },
          modelSelection,
          titleSeed: title,
          runtimeMode,
          interactionMode: DEFAULT_INTERACTION_MODE,
          bootstrap: {
            createThread: {
              projectId: project!.id,
              title,
              modelSelection,
              runtimeMode,
              interactionMode: DEFAULT_INTERACTION_MODE,
              branch: session.branch,
              worktreePath: session.worktreePath,
              createdAt: session.createdAt,
            },
          },
          createdAt: new Date().toISOString(),
        },
      });
    },
    onSent: () => finalizePromotedDraftThreadByRef(thread),
  });
  return null;
}
