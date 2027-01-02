import { accountEntryStorage, type PersistedValue } from "./zerops/draftStorage";
import {
  accountStorageKey,
  captureAccountLifetime,
  onAccountLifetimeClose,
  onAccountLifetimeOpen,
} from "./zerops/accountLifetime";
import { DraftId } from "./composerDraftId";
import {
  type CommandId,
  DEFAULT_MODEL,
  DEFAULT_MODEL_BY_PROVIDER,
  defaultInstanceIdForDriver,
  type EnvironmentId,
  MessageAbout,
  MessageId,
  ModelSelection,
  ProjectId,
  ProviderInstanceId,
  ProviderDriverKind,
  ProviderOptionSelection,
  RuntimeMode,
  type ServerProvider,
  type ScopedProjectRef,
  type ScopedThreadRef,
  ThreadId,
  PROVIDER_SEND_TURN_MAX_ATTACHMENTS,
} from "@t3tools/contracts";
import {
  parseScopedThreadKey,
  scopedProjectKey,
  scopeProjectRef,
  scopedThreadKey,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import * as Schema from "effect/Schema";
import * as Equal from "effect/Equal";
import { DeepMutable } from "effect/Types";
import { createModelSelection, normalizeModelSlug } from "@t3tools/shared/model";
import { selectionWithoutEffort } from "@t3tools/shared/zeropsEffort";
import { useEffect, useEffectEvent, useMemo, useRef } from "react";
import { resolveAppModelSelection, resolveAppModelSelectionForInstance } from "./modelSelection";
import { DEFAULT_RUNTIME_MODE, type ChatImageAttachment } from "./types";
import {
  type TerminalContextDraft,
  ensureInlineTerminalContextPlaceholders,
  inlineContexts,
  normalizeTerminalContextText,
  stripInlineTerminalContextPlaceholders,
} from "./lib/terminalContext";
import { create } from "zustand";
import { persist, type PersistStorage, type StorageValue } from "zustand/middleware";
import { useShallow } from "zustand/react/shallow";
import { askOfComposers } from "./lib/newVersion";
import { createDeferredStorage } from "./lib/storage";
import { getDefaultServerModel } from "./providerModels";
import { UnifiedSettings } from "@t3tools/contracts/settings";
import { ReviewCommentContextSchema, type ReviewCommentContext } from "./reviewCommentContext";
import {
  type ComposerPicture,
  INLINE_PICTURE_PLACEHOLDER,
  placeOfLabel,
  ensureInlinePicturePlaceholders,
  reconcileInlinePicturePlaceholders,
  restorePicturePlaces,
} from "./lib/composerPictures";
import { keepOriginals, readOriginal, sweepOriginals } from "./lib/composerOriginals";
import {
  INLINE_FILE_PLACEHOLDER,
  type ComposerFileAttachment,
  composerAttachmentCount,
  hydrateComposerFiles,
  normalizePersistedComposerFile,
  persistedComposerFiles,
  reconcileInlineFilePlaceholders,
  restoreFilePlaces,
} from "./lib/composerFiles";
const isRuntimeMode = Schema.is(RuntimeMode);
const isProviderDriverKind = Schema.is(ProviderDriverKind);
const isReviewCommentContext = Schema.is(ReviewCommentContextSchema);

export const COMPOSER_DRAFT_STORAGE_KEY = "t3code:composer-drafts:v2";
const COMPOSER_DRAFT_STORAGE_VERSION = 8;

const COMPOSER_PERSIST_DEBOUNCE_MS = 300;

// Keep the immutable state until flush. Hydration writebacks already have the persisted shape.
type ComposerPersistState =
  | { capturedState: ComposerDraftStoreState }
  | PersistedComposerDraftStoreState;

/** Whether storage took the last write whole. */
let draftsLanded = false;
const composerDebouncedStorage = createDeferredStorage<
  StorageValue<ComposerPersistState>,
  PersistedValue
>(
  {
    getItem: (name) => accountEntryStorage.getItem(name),
    setItem: (name, value) => {
      if (!changingAccount) draftsLanded = accountEntryStorage.setItem(name, value);
    },
    removeItem: (name) => accountEntryStorage.removeItem(name),
  },
  (value) => ({
    state:
      "capturedState" in value.state
        ? partializeComposerDraftStoreState(value.state.capturedState)
        : value.state,
    version: value.version ?? COMPOSER_DRAFT_STORAGE_VERSION,
  }),
  COMPOSER_PERSIST_DEBOUNCE_MS,
);

const composerPersistStorage: PersistStorage<ComposerPersistState> = {
  getItem: (name) => {
    // The account's entry storage is synchronous.
    const stored = composerDebouncedStorage.getItem(name);
    if (stored === null || stored instanceof Promise) {
      return null;
    }
    // Parsed persisted JSON. `merge` normalizes it from unknown,
    // so the cast mirrors the one zustand's createJSONStorage performs.
    return stored as StorageValue<ComposerPersistState>;
  },
  setItem: (name, value) => {
    if (!changingAccount) composerDebouncedStorage.setItem(name, value);
  },
  removeItem: (name) => composerDebouncedStorage.removeItem(name),
};

/** What a send saves is written at once, so the page may go before the message lands. */
function flushComposerDrafts() {
  try {
    composerDebouncedStorage.flush();
  } catch {
    // An unavailable site store still leaves the live message and its files in memory.
  }
}

/** Writes the drafts now, one refused before too; whether storage took them. */
export function saveComposerDrafts(): boolean {
  draftsLanded = false;
  useComposerDraftStore.setState({});
  flushComposerDrafts();
  return draftsLanded;
}

/** Whether a draft's pictures and files are all in what a save writes: each picture stored, each file uploaded. */
export const attachmentsStored = (draft: ComposerThreadDraftState): boolean => {
  const stored = new Set(draft.persistedAttachments.map(({ id }) => id));
  return (
    draft.images.every(({ id }) => stored.has(id) && !draft.nonPersistedImageIds.includes(id)) &&
    draft.files.every(({ uploaded }) => uploaded !== null)
  );
};

/** Whether a draft holds words, pictures or files only this page has: a reload would lose them. */
export const draftsUnsaved = (): boolean => {
  const held = () =>
    Object.values(useComposerDraftStore.getState().draftsByThreadKey).filter(
      composerDraftHasUserContent,
    );
  return held().length > 0 && (!saveComposerDrafts() || !held().every(attachmentsStored));
};
askOfComposers(draftsUnsaved);

// Flush pending composer draft writes before page unload to prevent data loss.
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  const flush = () => composerDebouncedStorage.flush();
  window.addEventListener("beforeunload", flush);
  // A phone closes a page it has hidden without asking it first.
  window.addEventListener("pagehide", flush);
}

const PersistedPictureRect = Schema.Struct({
  x: Schema.Number,
  y: Schema.Number,
  w: Schema.Number,
  h: Schema.Number,
});

const PersistedPictureMark = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("pin"),
    id: Schema.String,
    x: Schema.Number,
    y: Schema.Number,
    note: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("box"),
    id: Schema.String,
    x: Schema.Number,
    y: Schema.Number,
    w: Schema.Number,
    h: Schema.Number,
    note: Schema.String,
  }),
]);

/**
 * A picture's edits without the pasted file, which is too large to stand here: it is kept beside
 * the drafts (`composerOriginals.ts`) and comes back after a reload (`bringOriginalsBack`).
 */
const PersistedComposerPicture = Schema.Struct({
  sourceWidth: Schema.Number,
  sourceHeight: Schema.Number,
  crop: PersistedPictureRect,
  marks: Schema.mutable(Schema.Array(PersistedPictureMark)),
  width: Schema.Number,
  height: Schema.Number,
  asPasted: Schema.Boolean,
  /** The copy lacks the last crop or marks (`ComposerPicture.behind`): it does not go. */
  behind: Schema.optionalKey(Schema.Boolean),
  /** The pasted file goes too (`ComposerPicture.keepOriginal`), once it is back. */
  keepOriginal: Schema.optionalKey(Schema.Boolean),
});
type PersistedComposerPicture = typeof PersistedComposerPicture.Type;
const isPersistedComposerPicture = Schema.is(PersistedComposerPicture);

export const PersistedComposerImageAttachment = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  mimeType: Schema.String,
  sizeBytes: Schema.Number,
  dataUrl: Schema.String,
  picture: Schema.optionalKey(PersistedComposerPicture),
});
export type PersistedComposerImageAttachment = typeof PersistedComposerImageAttachment.Type;

/** What a model's capabilities say each option's default is: the shape the store reads of them. */
interface OptionDefaults {
  readonly optionDescriptors?:
    | ReadonlyArray<
        | {
            readonly id: string;
            readonly type: "select";
            readonly currentValue?: string | undefined;
            readonly options: ReadonlyArray<{
              readonly id: string;
              readonly isDefault?: boolean | undefined;
            }>;
          }
        | {
            readonly id: string;
            readonly type: "boolean";
            readonly currentValue?: boolean | undefined;
          }
      >
    | undefined;
}

/**
 * The options a person changed from the model's own defaults. A traits pick writes every option's
 * value, the untouched defaults too; only the changed ones are picks worth remembering. An option
 * the capabilities do not describe is kept: nothing says it is the default.
 */
function changedFromDefaults<Option extends { readonly id: string; readonly value: unknown }>(
  capabilities: OptionDefaults | null | undefined,
  selections: ReadonlyArray<Option> | undefined,
): ReadonlyArray<Option> | undefined {
  const descriptors = capabilities?.optionDescriptors ?? [];
  const changed = (selections ?? []).filter((selection) => {
    const descriptor = descriptors.find((candidate) => candidate.id === selection.id);
    if (descriptor === undefined) return true;
    const fallback =
      descriptor.type === "select"
        ? (descriptor.currentValue ?? descriptor.options.find((option) => option.isDefault)?.id)
        : descriptor.currentValue;
    return fallback !== selection.value;
  });
  return changed.length > 0 ? changed : undefined;
}

export interface ComposerImageAttachment extends Omit<ChatImageAttachment, "previewUrl"> {
  previewUrl: string;
  /** What goes to the Mate: for a picture, its fitted copy. */
  file: File;
  /** How a pasted picture's copy was made; absent for an image not yet made a picture. */
  picture?: ComposerPicture;
  /** The label it came back in place of (`landWordsBack`): a draft keeps that until it keeps this. */
  standsFor?: string;
}

/** A picture's edits as a draft keeps them. */
export function persistedPicture(picture: ComposerPicture): PersistedComposerPicture {
  return {
    sourceWidth: picture.sourceWidth,
    sourceHeight: picture.sourceHeight,
    crop: { ...picture.crop },
    marks: picture.marks.map((mark) => ({ ...mark })),
    width: picture.width,
    height: picture.height,
    asPasted: picture.asPasted,
    ...(picture.behind === true ? { behind: true } : {}),
    ...(picture.keepOriginal ? { keepOriginal: true } : {}),
  };
}

const PersistedTerminalContextDraft = Schema.Struct({
  id: Schema.String,
  threadId: ThreadId,
  createdAt: Schema.String,
  terminalId: Schema.String,
  terminalLabel: Schema.String,
  lineStart: Schema.Number,
  lineEnd: Schema.Number,
  kind: Schema.optionalKey(Schema.Literals(["terminal", "data", "design"])),
  token: Schema.optionalKey(Schema.String),
});
type PersistedTerminalContextDraft = typeof PersistedTerminalContextDraft.Type;

const PersistedComposerFileAttachment = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  mimeType: Schema.String,
  sizeBytes: Schema.Number,
  environmentId: Schema.String,
  attachmentId: Schema.String,
  uploadedAt: Schema.optionalKey(Schema.Number),
});

const persistedContentFields = {
  prompt: Schema.String,
  attachments: Schema.Array(PersistedComposerImageAttachment),
  // The draft's pictures in the order they sat, kept or not: a reload puts
  // each kept one back in its own place, and takes the place of one that
  // could not be kept out of the text.
  pictureIds: Schema.optionalKey(Schema.Array(Schema.String)),
  // The draft's files that finished uploading, by their upload (never their
  // bytes), and every file's id in the order they sat: a reload takes the
  // place of a file that was still uploading out of the text.
  files: Schema.optionalKey(Schema.Array(PersistedComposerFileAttachment)),
  fileIds: Schema.optionalKey(Schema.Array(Schema.String)),
  terminalContexts: Schema.optionalKey(Schema.Array(PersistedTerminalContextDraft)),
  reviewComments: Schema.optionalKey(Schema.Array(ReviewCommentContextSchema)),
};
/**
 * HQ's Send back of the revision a person asked to change, sent once their message is out
 * (`landAim`). Kept as what to send, so it is still sent where the page was reloaded meanwhile.
 */
const ChangeSendBack = Schema.Struct({
  kind: Schema.Literal("send-back-draft"),
  orgId: Schema.String,
  link: Schema.Struct({ appId: Schema.String, number: Schema.Number }),
  basis: Schema.NonEmptyString,
});
export type ChangeSendBack = typeof ChangeSendBack.Type;

const PersistedPendingSend = Schema.Struct({
  messageId: MessageId,
  ...persistedContentFields,
  about: Schema.optionalKey(MessageAbout),
  sendsBack: Schema.optionalKey(ChangeSendBack),
  messageKey: Schema.optionalKey(Schema.String),
});
type PersistedPendingSend = typeof PersistedPendingSend.Type;
const isPersistedPendingSend = Schema.is(PersistedPendingSend);
const isChangeSendBack = Schema.is(ChangeSendBack);

/** A saved message keeps its words and pictures where its Send back is one HQ no longer takes. */
function withoutOldSendBack(send: PersistedPendingSend): PersistedPendingSend {
  const { sendsBack, ...rest } = send;
  return sendsBack === undefined || isChangeSendBack(sendsBack) ? send : rest;
}

/**
 * The task a composer's words are to become (`composerTask.ts`): the mode chosen, its title, who
 * takes it, and the card its put goes under, so a put pressed again after a reload is the same put.
 */
const ComposerTaskDraft = Schema.Struct({
  mode: Schema.Literals(["chat", "auto", "manual"]),
  title: Schema.String,
  choice: Schema.Struct({ forMate: Schema.NullOr(Schema.String), urgent: Schema.Boolean }),
  card: Schema.String,
  /** The task an earlier put of this draft made, and the title and words the draft had then. */
  made: Schema.optionalKey(
    Schema.Struct({
      appId: Schema.String,
      taskId: Schema.String,
      title: Schema.String,
      prompt: Schema.String,
    }),
  ),
});
export type ComposerTaskDraft = typeof ComposerTaskDraft.Type;
const isComposerTaskDraft = Schema.is(ComposerTaskDraft);

/** A task as a draft holds it: none once it is plain chat with no title. */
const standingTask = (task: unknown): ComposerTaskDraft | undefined =>
  isComposerTaskDraft(task) && (task.mode !== "chat" || task.title !== "") ? task : undefined;

/** `draft` with `task` in place of its own. */
function withTask(
  draft: ComposerThreadDraftState,
  task: ComposerTaskDraft | undefined,
): ComposerThreadDraftState {
  const { task: _own, ...rest } = draft;
  return task === undefined ? rest : { ...rest, task };
}

const PersistedComposerThreadDraftState = Schema.Struct({
  ...persistedContentFields,
  task: Schema.optionalKey(ComposerTaskDraft),
  pendingSends: Schema.optionalKey(Schema.Array(PersistedPendingSend)),
  wordsBack: Schema.optionalKey(Schema.Array(Schema.String)),
  // Keyed by `ProviderInstanceId` (open branded slug) so custom provider
  // instances (e.g. `codex_personal`) round-trip alongside the built-in
  // `codex` / `claudeAgent` / ... entries. Every prior `ProviderDriverKind`
  // literal satisfies the `ProviderInstanceId` slug pattern, so existing
  // persisted drafts decode unchanged.
  //
  // The record's value schema is NOT wrapped in `Schema.optionalKey`:
  // that helper is only meaningful on property signatures with a known
  // key set, and `Schema.Record(<branded string>, …)` produces an index
  // signature at runtime (Schema rejects the combination). Absence of
  // an entry already encodes "no selection for this instance".
  modelSelectionByProvider: Schema.optionalKey(Schema.Record(ProviderInstanceId, ModelSelection)),
  activeProvider: Schema.optionalKey(Schema.NullOr(ProviderInstanceId)),
  runtimeMode: Schema.optionalKey(RuntimeMode),
});
type PersistedComposerThreadDraftState = typeof PersistedComposerThreadDraftState.Type;

/** Per-provider record of generic option selections, derived for downstream consumers. */
type ProviderOptionSelectionsByProvider = Partial<
  Record<string, ReadonlyArray<ProviderOptionSelection>>
>;

const PersistedDraftThreadState = Schema.Struct({
  threadId: ThreadId,
  environmentId: Schema.String,
  projectId: ProjectId,
  logicalProjectKey: Schema.optionalKey(Schema.String),
  createdAt: Schema.String,
  runtimeMode: RuntimeMode,
  branch: Schema.NullOr(Schema.String),
  worktreePath: Schema.NullOr(Schema.String),
  promotedTo: Schema.optionalKey(
    Schema.NullOr(
      Schema.Struct({
        environmentId: Schema.String,
        threadId: Schema.String,
      }),
    ),
  ),
});
type PersistedDraftThreadState = typeof PersistedDraftThreadState.Type;

const AimedAt = Schema.Struct({ ...MessageAbout.fields, appId: Schema.String });
const isAimedAt = Schema.is(AimedAt);
const PersistedComposerAim = Schema.Struct({
  about: AimedAt,
  sendsBack: Schema.optionalKey(ChangeSendBack),
});

const PersistedComposerDraftStoreState = Schema.Struct({
  draftsByThreadKey: Schema.Record(Schema.String, PersistedComposerThreadDraftState),
  aimsByThreadKey: Schema.optionalKey(Schema.Record(Schema.String, PersistedComposerAim)),
  draftThreadsByThreadKey: Schema.Record(Schema.String, PersistedDraftThreadState),
  logicalProjectDraftThreadKeyByLogicalProjectKey: Schema.Record(Schema.String, Schema.String),
  stickyModelSelectionByProvider: Schema.optionalKey(
    Schema.Record(ProviderInstanceId, ModelSelection),
  ),
  stickyActiveProvider: Schema.optionalKey(Schema.NullOr(ProviderInstanceId)),
});
type PersistedComposerDraftStoreState = typeof PersistedComposerDraftStoreState.Type;

/**
 * Composer content keyed by either a draft session (`DraftId`) or a real server
 * thread (`ScopedThreadRef`). This is the editable payload shown in the composer.
 */
type ComposerContent = {
  prompt: string;
  images: ComposerImageAttachment[];
  nonPersistedImageIds: string[];
  persistedAttachments: PersistedComposerImageAttachment[];
  /** Files that are not pictures, matched by order to the prompt's file places. */
  files: ComposerFileAttachment[];
  terminalContexts: TerminalContextDraft[];
  reviewComments: ReviewCommentContext[];
};

interface ComposerSend {
  messageId: MessageId;
  content: ComposerContent;
  /** What it is about, and the Send back that goes once it is out (`ComposerAim`). */
  about?: MessageAbout;
  sendsBack?: ChangeSendBack;
  /** The words as they went under this id (`messageKey`): its Mate says whether it has them. */
  messageKey?: string;
}

export interface ComposerThreadDraftState extends ComposerContent {
  /**
   * Messages out of the composer whose words stay saved until it is known what became of them.
   * `elsewhere` is another tab's: carried so that writing the draft here keeps it, never settled
   * or waited for.
   */
  pendingSends?: Array<
    ComposerSend & { phase: "sending" | "failed" | "recovering" | "elsewhere" | "sending-back" }
  >;
  /**
   * The messages whose words came back into this draft (`putWordsBack`), written with it: storage
   * that has one has its words too. Gone once the draft is emptied or sent.
   */
  wordsBack?: ReadonlyArray<string>;
  /** The task its words are to become; absent: a message, as always. */
  task?: ComposerTaskDraft;
  /**
   * Per-instance model selection. Keyed by `ProviderInstanceId` (open
   * branded slug) so a default `codex` instance and a user-authored
   * `codex_personal` instance each persist their own selected model.
   */
  modelSelectionByProvider: Partial<Record<ProviderInstanceId, ModelSelection>>;
  /** Routing key of the last picked instance (see `modelSelectionByProvider`). */
  activeProvider: ProviderInstanceId | null;
  runtimeMode: RuntimeMode | null;
}

/**
 * True when the user has invested real content in the draft: typed text, a
 * task's title or any attachment/context. Model selection and mode choices alone do not
 * count. When starting a conversation, a draft with content keeps its settings.
 */
export function composerDraftHasUserContent(
  draft: ComposerThreadDraftState | null | undefined,
): boolean {
  if (!draft) {
    return false;
  }
  return (
    draft.prompt.trim().length > 0 ||
    (draft.task?.title.trim() ?? "") !== "" ||
    draft.images.length > 0 ||
    draft.files.length > 0 ||
    draft.persistedAttachments.length > 0 ||
    draft.terminalContexts.length > 0 ||
    draft.reviewComments.length > 0
  );
}

/**
 * Mutable routing and execution context for a pre-thread draft session.
 *
 * Unlike a real server thread, a draft session can still change target
 * environment/worktree configuration before the first send.
 */
interface DraftSessionState {
  threadId: ThreadId;
  environmentId: EnvironmentId;
  projectId: ProjectId;
  logicalProjectKey: string;
  createdAt: string;
  runtimeMode: RuntimeMode;
  branch: string | null;
  worktreePath: string | null;
  promotedTo?: ScopedThreadRef | null;
}

export type DraftThreadState = DraftSessionState;

/**
 * Draft session metadata paired with its stable draft-session identity.
 */
interface ProjectDraftSession extends DraftSessionState {
  draftId: DraftId;
}

/**
 * App-facing composer identity:
 * - `DraftId` for pre-thread draft sessions
 * - `ScopedThreadRef` for server-backed threads
 *
 * Raw `ThreadId` is intentionally excluded so callers cannot drop environment
 * identity for real threads.
 */
export type ComposerThreadTarget = ScopedThreadRef | DraftId;

/** The ids a send carries so that clients making the same send make the same command. */
export interface ComposerSendIds {
  readonly commandId: CommandId;
  readonly messageId: MessageId;
  /**
   * A press on a page asked for this send (`useAskMate`), not the person's typing: it never names
   * the conversation — neither its title nor its subject.
   */
  readonly fromPanel?: true;
  /** The Mate sent it for the person on a voice call: its bubble says so. */
  readonly fromCall?: true;
  /**
   * What a page wrote it about (a review's fix: the change, `MessageAbout`): its Mate's row says
   * it works on it while its run is on.
   */
  readonly about?: MessageAbout;
  /**
   * The run that broke off which a press sends this to go on with (Try again, Continue after a
   * restart): its Mate's run joins that one, so it works on what that one worked on.
   */
  readonly continues?: string;
}

/**
 * What a composer is aimed at: the Draft its next send goes about (`ComposerSendIds.about`), by
 * its application and its number there. The page that aims it shows the Draft, so it always
 * knows the application; only the wire leaves it optional (`MessageAbout`).
 */
export type ComposerAimAbout = NonNullable<ComposerSendIds["about"]> & { readonly appId: string };

/**
 * An aim as the store holds it: what the send goes about, and the change to send back once the
 * person's message is out (`sendsBack`, "Ask <Mate> to change it": never at its press, so an aim
 * cleared unsent did nothing). The message to the Mate carries only `about`.
 */
interface ComposerAim {
  readonly about: ComposerAimAbout;
  readonly sendsBack?: ChangeSendBack;
}

/** What a surface asked the composer to send: its words, and its ids when it carries some. */
interface ComposerSendRequest {
  readonly prompt: string;
  readonly ids?: ComposerSendIds | undefined;
}

/**
 * Persisted store for composer content plus draft-session metadata.
 *
 * The store intentionally models two domains:
 * - draft sessions keyed by `DraftId`
 * - server thread composer state keyed by `ScopedThreadRef`
 */
interface ComposerDraftStoreState {
  draftsByThreadKey: Record<string, ComposerThreadDraftState>;
  /**
   * Prompts a surface has asked the composer to send, by thread. Never
   * persisted: a send the app did not get to before a reload is a send the
   * person did not watch happen, and it must not fire on the next boot.
   */
  sendRequestsByThreadKey: Record<string, ComposerSendRequest>;
  /**
   * The Draft each conversation's composer is aimed at ("Ask <Mate> to change it" on its card),
   * until the person sends or clears it: its chip names it, nothing is written into the field, and
   * the next send goes about it (`MessageAbout`). Kept over a reload, unless it is out with a
   * message: that one is saved with what it is about.
   */
  aimsByThreadKey: Record<string, ComposerAim>;
  draftThreadsByThreadKey: Record<string, DraftThreadState>;
  logicalProjectDraftThreadKeyByLogicalProjectKey: Record<string, string>;
  backgroundSubmissionThreadKeys: Record<string, true>;
  stickyModelSelectionByProvider: Partial<Record<ProviderInstanceId, ModelSelection>>;
  stickyActiveProvider: ProviderInstanceId | null;
  /** Returns the editable composer content for a draft session or server thread. */
  getComposerDraft: (target: ComposerThreadTarget) => ComposerThreadDraftState | null;
  /** Looks up the active draft session for a logical project identity. */
  getDraftThreadByLogicalProjectKey: (logicalProjectKey: string) => ProjectDraftSession | null;
  getDraftSessionByLogicalProjectKey: (logicalProjectKey: string) => ProjectDraftSession | null;
  getDraftThreadByProjectRef: (projectRef: ScopedProjectRef) => ProjectDraftSession | null;
  getDraftSessionByProjectRef: (projectRef: ScopedProjectRef) => ProjectDraftSession | null;
  /** Reads mutable draft-session metadata by `DraftId`. */
  getDraftSession: (draftId: DraftId) => DraftSessionState | null;
  /** Resolves a server-thread ref back to a matching draft session when one exists. */
  getDraftSessionByRef: (threadRef: ScopedThreadRef) => DraftSessionState | null;
  getDraftThreadByRef: (threadRef: ScopedThreadRef) => DraftThreadState | null;
  getDraftThread: (threadRef: ComposerThreadTarget) => DraftThreadState | null;
  listDraftThreadKeys: () => string[];
  hasDraftThreadsInEnvironment: (environmentId: EnvironmentId) => boolean;
  /** Creates or updates the draft session tracked for a logical project. */
  setLogicalProjectDraftThreadId: (
    logicalProjectKey: string,
    projectRef: ScopedProjectRef,
    draftId: DraftId,
    options?: {
      threadId?: ThreadId;
      branch?: string | null;
      worktreePath?: string | null;
      createdAt?: string;
      runtimeMode?: RuntimeMode;
    },
  ) => void;
  /** Creates or updates the draft session tracked for a concrete project ref. */
  setProjectDraftThreadId: (
    projectRef: ScopedProjectRef,
    draftId: DraftId,
    options?: {
      threadId?: ThreadId;
      branch?: string | null;
      worktreePath?: string | null;
      createdAt?: string;
      runtimeMode?: RuntimeMode;
    },
  ) => void;
  /** Updates mutable draft-session metadata without touching composer content. */
  setDraftThreadContext: (
    threadRef: ComposerThreadTarget,
    options: {
      branch?: string | null;
      worktreePath?: string | null;
      projectRef?: ScopedProjectRef;
      createdAt?: string;
      runtimeMode?: RuntimeMode;
    },
  ) => void;
  clearProjectDraftThreadId: (projectRef: ScopedProjectRef) => void;
  clearProjectDraftThreadById: (
    projectRef: ScopedProjectRef,
    threadRef: ComposerThreadTarget,
  ) => void;
  /** Marks a draft session as being promoted to a real server thread. */
  markDraftThreadPromoting: (threadRef: ComposerThreadTarget, promotedTo?: ScopedThreadRef) => void;
  /** Removes draft-session metadata after promotion is complete. */
  finalizePromotedDraftThread: (threadRef: ComposerThreadTarget) => void;
  clearDraftThread: (threadRef: ComposerThreadTarget) => void;
  setStickyModelSelection: (modelSelection: ModelSelection | null | undefined) => void;
  setPrompt: (threadRef: ComposerThreadTarget, prompt: string) => void;
  /**
   * Writes a prompt and asks the composer to send it, rather than leaving it
   * for a person to press send.
   *
   * Every hand-over to a Mate used to stop at composing (spec §5.4). A confirm
   * dialog moves that decision earlier — the person has already read the exact
   * request and pressed *Send* — so the composer carries it out. Sending stays
   * the composer's job because only it knows the model selection, the runtime
   * mode and the attachments a turn needs; a dialog reproducing that would be a
   * second, worse sender.
   *
   * `ids` are for a send several clients may make at once (a Mate's stand-up,
   * asked by every client its person has open): the same ids make the same
   * command, and the server takes a command once.
   *
   * Words the person typed there and did not send are never written over, nor sent for them: a
   * prompt that does not carry them joins them in the composer, and all of it waits for the
   * person's own Send. `false` then: the asker says so.
   */
  requestSend: (threadRef: ComposerThreadTarget, prompt: string, ids?: ComposerSendIds) => boolean;
  /** Taken once by the composer, so a re-render never sends twice. */
  takeSendRequest: (threadRef: ComposerThreadTarget) => ComposerSendRequest | null;
  /** Withdraws the filed request carrying `messageId`; false when none is filed. */
  withdrawSendRequest: (messageId: MessageId) => boolean;
  /** Aims the conversation's composer at `about`, in place of any aim before (`ComposerAim`). */
  aimComposer: (
    threadRef: ComposerThreadTarget,
    about: ComposerAimAbout,
    sendsBack?: ChangeSendBack,
  ) => void;
  /** The composer is aimed at nothing: its aim went with a send, or the person cleared it. */
  clearComposerAim: (threadRef: ComposerThreadTarget) => void;
  /** What the conversation's next send goes about, read once as it goes. */
  getComposerAim: (threadRef: ComposerThreadTarget) => ComposerAimAbout | undefined;
  /** The change to send back once the aimed message is out, read with the aim as it goes. */
  getComposerAimBack: (threadRef: ComposerThreadTarget) => ChangeSendBack | undefined;
  /** Sets the task a draft's words are to become, from the one it has; `null`: none. */
  setComposerTask: (
    threadRef: ComposerThreadTarget,
    task:
      | ComposerTaskDraft
      | null
      | ((now: ComposerTaskDraft | undefined) => ComposerTaskDraft | null | undefined),
  ) => void;
  /** These messages' words stand in the draft (`wordsBack`), or no more. */
  markWordsBack: (
    threadRef: ComposerThreadTarget,
    messageIds: ReadonlyArray<string>,
    there: boolean,
  ) => void;
  setTerminalContexts: (threadRef: ComposerThreadTarget, contexts: TerminalContextDraft[]) => void;
  setModelSelection: (
    threadRef: ComposerThreadTarget,
    modelSelection: ModelSelection | null | undefined,
    opts?: {
      /**
       * Replace the stored entry outright instead of preserving its
       * existing options when the incoming selection has none. Used when
       * the selection is a complete snapshot (e.g. carried from another
       * thread) rather than a model-only change.
       */
      replaceOptions?: boolean;
    },
  ) => void;
  /** Drop the draft's model pick, so the thread's own selection shows. */
  clearModelSelection: (threadRef: ComposerThreadTarget) => void;
  /** Replace the model options for one or more providers in the draft. */
  setModelOptions: (
    threadRef: ComposerThreadTarget,
    modelOptions:
      | Partial<Record<string, ReadonlyArray<ProviderOptionSelection>>>
      | null
      | undefined,
  ) => void;
  applyStickyState: (threadRef: ComposerThreadTarget) => void;
  setProviderModelOptions: (
    threadRef: ComposerThreadTarget,
    provider: ProviderDriverKind,
    nextProviderOptions: ReadonlyArray<ProviderOptionSelection> | null | undefined,
    options?: {
      instanceId?: ProviderInstanceId | null | undefined;
      model?: string | null | undefined;
      persistSticky?: boolean;
      /** The model's capabilities: the remembered pick keeps only the options changed from its defaults. */
      capabilities?: OptionDefaults | null | undefined;
    },
  ) => void;
  setRuntimeMode: (
    threadRef: ComposerThreadTarget,
    runtimeMode: RuntimeMode | null | undefined,
  ) => void;
  /** The conversation stands in this mode: a pick of it is done with, not kept over a later one. */
  settleRuntimeMode: (threadRef: ComposerThreadTarget, conversationMode: RuntimeMode) => void;
  addImage: (threadRef: ComposerThreadTarget, image: ComposerImageAttachment) => void;
  addImages: (threadRef: ComposerThreadTarget, images: ComposerImageAttachment[]) => void;
  /**
   * A picture pasted into the text: the prompt holding its new place, and the
   * image at its index among the pictures, so the n-th place stays images[n].
   */
  insertImage: (
    threadRef: ComposerThreadTarget,
    prompt: string,
    image: ComposerImageAttachment,
    index: number,
  ) => void;
  /** An image made again (a picture's new copy), in its place. */
  updateImage: (threadRef: ComposerThreadTarget, image: ComposerImageAttachment) => void;
  /** The images the text still holds, in the text's order; the rest go. */
  /**
   * The draft's images become the text's, in its order: an image the text no
   * longer holds goes, and one of `returning` the text holds again (an undo,
   * a paste after a cut) comes back.
   */
  syncImages: (
    threadRef: ComposerThreadTarget,
    imageIds: ReadonlyArray<string>,
    returning?: ReadonlyArray<ComposerImageAttachment>,
  ) => void;
  removeImage: (threadRef: ComposerThreadTarget, imageId: string) => void;
  /**
   * A file added to the text: the prompt holding its new place, and the file
   * at its index among the files, so the n-th file place stays files[n].
   */
  insertFile: (
    threadRef: ComposerThreadTarget,
    prompt: string,
    file: ComposerFileAttachment,
    index: number,
  ) => void;
  /** A file changed in its place (its upload finished). */
  updateFile: (threadRef: ComposerThreadTarget, file: ComposerFileAttachment) => void;
  /**
   * The draft's files become the text's, in its order: a file the text no
   * longer holds goes, and one of `returning` the text holds again comes back.
   */
  syncFiles: (
    threadRef: ComposerThreadTarget,
    fileIds: ReadonlyArray<string>,
    returning?: ReadonlyArray<ComposerFileAttachment>,
  ) => void;
  insertTerminalContext: (
    threadRef: ComposerThreadTarget,
    prompt: string,
    context: TerminalContextDraft,
    index: number,
  ) => boolean;
  addTerminalContext: (threadRef: ComposerThreadTarget, context: TerminalContextDraft) => void;
  addTerminalContexts: (threadRef: ComposerThreadTarget, contexts: TerminalContextDraft[]) => void;
  removeTerminalContext: (threadRef: ComposerThreadTarget, contextId: string) => void;
  clearTerminalContexts: (threadRef: ComposerThreadTarget) => void;
  addReviewComment: (threadRef: ComposerThreadTarget, comment: ReviewCommentContext) => void;
  setReviewComments: (
    threadRef: ComposerThreadTarget,
    comments: ReadonlyArray<ReviewCommentContext>,
  ) => void;
  removeReviewComment: (threadRef: ComposerThreadTarget, commentId: string) => void;
  clearPersistedAttachments: (threadRef: ComposerThreadTarget) => void;
  syncPersistedAttachments: (
    threadRef: ComposerThreadTarget,
    attachments: PersistedComposerImageAttachment[],
  ) => void;
  clearComposerContent: (
    threadRef: ComposerThreadTarget,
    sending?: ComposerSend,
    /** The composer as it was at the press: what the person added to it since stays. */
    sent?: ComposerContent,
  ) => void;
  /**
   * Saves a message that goes past what the composer holds, a call's order beside unfinished words:
   * the draft keeps everything, and its own Send is not held up.
   */
  saveComposerSend: (threadRef: ComposerThreadTarget, send: ComposerSend) => void;
  /** A saved message goes again under another id: its words stand saved under that one. */
  renameComposerSend: (threadRef: ComposerThreadTarget, from: MessageId, to: MessageId) => void;
  /** A saved message leaves with these words (`messageKey`), kept before it does. */
  keyComposerSend: (threadRef: ComposerThreadTarget, messageId: MessageId, key: string) => void;
  settleComposerSend: (
    threadRef: ComposerThreadTarget,
    messageId: MessageId,
    outcome: "accepted" | "restore" | "failed" | "sending-back",
    retryImages?: ComposerImageAttachment[],
  ) => void;
  /**
   * Clears only the prompt text and image attachments, preserving terminal /
   * element contexts, files, preview annotations, and review comments. Used by the
   * prompt stash, which can only round-trip text + images: clearing the
   * session-bound contexts would destroy state nothing can restore.
   */
  clearComposerPromptAndImages: (threadRef: ComposerThreadTarget) => void;
  /**
   * Moves the prompt text and image attachments from one composer target to
   * another. Used when a draft changes project: the new project gets its own
   * draft session and the typed content follows it. Session-bound extras
   * (terminal / element contexts, preview annotations, review comments) stay
   * on the source — they reference sessions of the source thread that the
   * destination cannot use.
   */
  moveComposerPromptAndImages: (from: ComposerThreadTarget, to: ComposerThreadTarget) => void;
}

interface EffectiveComposerModelState {
  selectedModel: string;
  modelOptions: ProviderOptionSelectionsByProvider | null;
}

interface ComposerDraftModelState {
  activeProvider: ProviderInstanceId | null;
  modelSelectionByProvider: Partial<Record<ProviderInstanceId, ModelSelection>>;
}

function providerSelectionsFromModelSelection(
  modelSelection: ModelSelection | null | undefined,
): ProviderOptionSelectionsByProvider | null {
  if (!modelSelection) {
    return null;
  }
  const options = modelSelection.options;
  if (!options || options.length === 0) {
    return null;
  }
  return { [modelSelection.instanceId]: options };
}

function modelSelectionByProviderToOptions(
  map: Partial<Record<string, ModelSelection>> | null | undefined,
): ProviderOptionSelectionsByProvider | null {
  if (!map) return null;
  const result: ProviderOptionSelectionsByProvider = {};
  for (const [provider, selection] of Object.entries(map)) {
    if (selection?.options && selection.options.length > 0) {
      result[provider] = selection.options;
    }
  }
  return Object.keys(result).length > 0 ? result : null;
}

function cloneModelSelection(selection: ModelSelection): DeepMutable<ModelSelection> {
  return {
    ...selection,
    ...(selection.options ? { options: selection.options.map((option) => ({ ...option })) } : {}),
  } as DeepMutable<ModelSelection>;
}

function compactModelSelectionByProvider(
  selections: Partial<Record<ProviderInstanceId, ModelSelection>>,
): DeepMutable<Record<ProviderInstanceId, ModelSelection>> {
  const entries: Array<[string, DeepMutable<ModelSelection>]> = [];
  for (const [provider, selection] of Object.entries(selections)) {
    if (selection !== undefined) {
      entries.push([provider, cloneModelSelection(selection)]);
    }
  }
  return Object.fromEntries(entries) as DeepMutable<Record<ProviderInstanceId, ModelSelection>>;
}

const EMPTY_PERSISTED_DRAFT_STORE_STATE = Object.freeze<PersistedComposerDraftStoreState>({
  draftsByThreadKey: {},
  draftThreadsByThreadKey: {},
  logicalProjectDraftThreadKeyByLogicalProjectKey: {},
  stickyModelSelectionByProvider: {},
  stickyActiveProvider: null,
});

const EMPTY_IMAGES: ComposerImageAttachment[] = [];
const EMPTY_IDS: string[] = [];
const EMPTY_PERSISTED_ATTACHMENTS: PersistedComposerImageAttachment[] = [];
const EMPTY_TERMINAL_CONTEXTS: TerminalContextDraft[] = [];
const EMPTY_FILES: ComposerFileAttachment[] = [];
Object.freeze(EMPTY_FILES);
const EMPTY_REVIEW_COMMENTS: ReviewCommentContext[] = [];
Object.freeze(EMPTY_IMAGES);
Object.freeze(EMPTY_IDS);
Object.freeze(EMPTY_PERSISTED_ATTACHMENTS);
Object.freeze(EMPTY_REVIEW_COMMENTS);
const EMPTY_MODEL_SELECTION_BY_PROVIDER: Partial<Record<ProviderDriverKind, ModelSelection>> =
  Object.freeze({});
const EMPTY_COMPOSER_DRAFT_MODEL_STATE = Object.freeze<ComposerDraftModelState>({
  activeProvider: null,
  modelSelectionByProvider: EMPTY_MODEL_SELECTION_BY_PROVIDER,
});

const EMPTY_THREAD_DRAFT = Object.freeze<ComposerThreadDraftState>({
  prompt: "",
  images: EMPTY_IMAGES,
  nonPersistedImageIds: EMPTY_IDS,
  persistedAttachments: EMPTY_PERSISTED_ATTACHMENTS,
  files: EMPTY_FILES,
  terminalContexts: EMPTY_TERMINAL_CONTEXTS,
  reviewComments: EMPTY_REVIEW_COMMENTS,
  modelSelectionByProvider: EMPTY_MODEL_SELECTION_BY_PROVIDER,
  activeProvider: null,
  runtimeMode: null,
});

const { prompt: _noWords, ...EMPTY_DRAFT_BESIDE_WORDS } = EMPTY_THREAD_DRAFT;

/** A draft's model picks, or the one "none" a draft not made yet reads as: no pick is no change. */
function modelSelectionsOrNone(
  selections: ComposerThreadDraftState["modelSelectionByProvider"],
): ComposerThreadDraftState["modelSelectionByProvider"] {
  return Object.keys(selections).length === 0 ? EMPTY_MODEL_SELECTION_BY_PROVIDER : selections;
}

/**
 * Canonical factory for a blank `ComposerThreadDraftState`. Exported so tests
 * (and any other call sites) can build a draft without re-declaring every
 * slice — adding a new field to the interface (e.g. `terminalContexts`) only
 * has to be reflected here, not in every stub.
 */
function createEmptyThreadDraft(): ComposerThreadDraftState {
  return {
    prompt: "",
    images: [],
    nonPersistedImageIds: [],
    persistedAttachments: [],
    files: [],
    terminalContexts: [],
    reviewComments: [],
    modelSelectionByProvider: {},
    activeProvider: null,
    runtimeMode: null,
  };
}

/**
 * A data context is identified by where it came from, never by how many lines
 * its snapshot happens to have: re-picking the same table after its schema
 * changed must still be the same chip, not a second one.
 */
function terminalContextDedupKey(context: TerminalContextDraft): string {
  // One attachment a draft for what the canvas points at now; a design named in the words is its
  // own chip.
  if (context.pointed === true) {
    return "pointed";
  }
  if (context.kind === "design") {
    return "design";
  }
  if (context.kind === "data") {
    return `data\u0000${context.terminalId}`;
  }
  return `${context.terminalId}\u0000${context.lineStart}\u0000${context.lineEnd}`;
}

function normalizeTerminalContextForThread(
  threadId: ThreadId,
  context: TerminalContextDraft,
): TerminalContextDraft | null {
  const terminalId = context.terminalId.trim();
  const terminalLabel = context.terminalLabel.trim();
  if (terminalId.length === 0 || terminalLabel.length === 0) {
    return null;
  }
  const lineStart = Math.max(1, Math.floor(context.lineStart));
  const lineEnd = Math.max(lineStart, Math.floor(context.lineEnd));
  const token = context.token?.trim() ?? "";
  return {
    ...context,
    threadId,
    terminalId,
    terminalLabel,
    lineStart,
    lineEnd,
    text: normalizeTerminalContextText(context.text),
    ...(token.length > 0 ? { token } : {}),
  };
}

function normalizeTerminalContextsForThread(
  threadId: ThreadId,
  contexts: ReadonlyArray<TerminalContextDraft>,
): TerminalContextDraft[] {
  const existingIds = new Set<string>();
  const existingDedupKeys = new Set<string>();
  const normalizedContexts: TerminalContextDraft[] = [];

  for (const context of contexts) {
    const normalizedContext = normalizeTerminalContextForThread(threadId, context);
    if (!normalizedContext) {
      continue;
    }
    const dedupKey = terminalContextDedupKey(normalizedContext);
    if (existingIds.has(normalizedContext.id) || existingDedupKeys.has(dedupKey)) {
      continue;
    }
    normalizedContexts.push(normalizedContext);
    existingIds.add(normalizedContext.id);
    existingDedupKeys.add(dedupKey);
  }

  return normalizedContexts;
}

/** A draft whose words are gone from it, sent or taken out: none that came back stands there. */
function withoutWordsBack(draft: ComposerThreadDraftState): ComposerThreadDraftState {
  const { wordsBack: _gone, ...rest } = draft;
  return rest;
}

function shouldRemoveDraft(draft: ComposerThreadDraftState): boolean {
  return (
    !draft.pendingSends?.length &&
    draft.task === undefined &&
    draft.prompt.length === 0 &&
    draft.images.length === 0 &&
    draft.files.length === 0 &&
    draft.persistedAttachments.length === 0 &&
    draft.terminalContexts.length === 0 &&
    draft.reviewComments.length === 0 &&
    Object.keys(draft.modelSelectionByProvider).length === 0 &&
    draft.activeProvider === null &&
    draft.runtimeMode === null
  );
}

function normalizeProviderDriverKind(value: unknown): ProviderDriverKind | null {
  return isProviderDriverKind(value) ? value : null;
}

/**
 * Match the `ProviderInstanceId` slug pattern (letter followed by
 * letters/digits/`-`/`_`, 1..64 chars). Permissive validator — the schema
 * layer owns authoritative validation; this is used inline to gate typed
 * writes to the draft's instance-keyed maps without pulling the full
 * Effect Schema runtime into the hot path.
 */
const PROVIDER_INSTANCE_ID_PATTERN = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;

/**
 * Coerce an arbitrary persisted value into a valid `ProviderInstanceId`, a
 * default instance's driver-kind slug or a custom instance slug (e.g.
 * `codex_personal`).
 */
function normalizeProviderInstanceId(value: unknown): ProviderInstanceId | null {
  if (typeof value !== "string") return null;
  if (!PROVIDER_INSTANCE_ID_PATTERN.test(value)) return null;
  return value as ProviderInstanceId;
}

/**
 * Coerce an unknown value into a `ReadonlyArray<ProviderOptionSelection>`: an
 * array of `{ id, value }` entries.
 *
 * Validation is intentionally permissive: descriptors are the source of truth
 * for which option ids are meaningful for a given provider/model. Anything
 * outside the descriptor list is harmless trailing data and will simply be
 * ignored downstream.
 */
function coerceProviderOptionSelections(
  value: unknown,
): ReadonlyArray<ProviderOptionSelection> | undefined {
  if (Array.isArray(value)) {
    const out: ProviderOptionSelection[] = [];
    for (const entry of value) {
      if (!entry || typeof entry !== "object") continue;
      const record = entry as Record<string, unknown>;
      const id = record.id;
      const optionValue = record.value;
      if (typeof id !== "string" || id.length === 0) continue;
      if (typeof optionValue === "string" || typeof optionValue === "boolean") {
        out.push({ id, value: optionValue });
      }
    }
    return out.length > 0 ? out : undefined;
  }
  return undefined;
}

// Returns a model selection whose `instanceId` is a valid
// `ProviderInstanceId` slug. Selections whose instance id doesn't match the
// slug pattern collapse to `null` — caller is responsible for deciding
// whether that's a dropped write or a routed error.
function normalizeModelSelection(
  value: ModelSelection | null | undefined,
): NormalizedModelSelection | null {
  if (!value) {
    return null;
  }
  const instanceId = normalizeProviderInstanceId(value.instanceId);
  if (instanceId === null) {
    return null;
  }
  // Instance-only selections are not reverse-inferred into a driver kind
  // here; they get generic default normalization.
  const model = normalizeModelSlug(value.model, ProviderDriverKind.make("codex"));
  if (!model) {
    return null;
  }
  const options = Array.isArray(value.options)
    ? coerceProviderOptionSelections(value.options)
    : undefined;
  return createModelSelection(instanceId, model, options) as NormalizedModelSelection;
}

type NormalizedModelSelection = Omit<ModelSelection, "instanceId"> & {
  readonly instanceId: ProviderInstanceId;
};

export function deriveEffectiveComposerModelState(input: {
  draft:
    | Pick<ComposerThreadDraftState, "modelSelectionByProvider" | "activeProvider">
    | null
    | undefined;
  /** A started conversation keeps its own model even after Settings hides it. */
  threadStarted: boolean;
  providers: ReadonlyArray<ServerProvider>;
  selectedProvider: ProviderDriverKind;
  /**
   * Optional routing key of the instance whose selection should override
   * the driver-level lookup. When present, the draft is queried by
   * `modelSelectionByProvider[selectedInstanceId]` so a custom Codex
   * instance (e.g. `codex_personal`) reads its own saved model instead of
   * collapsing to the default Codex bucket.
   */
  selectedInstanceId?: ProviderInstanceId | null | undefined;
  threadModelSelection: ModelSelection | null | undefined;
  projectModelSelection: ModelSelection | null | undefined;
  settings: UnifiedSettings;
}): EffectiveComposerModelState {
  const baseModelCandidate =
    input.threadModelSelection?.model ?? input.projectModelSelection?.model ?? null;
  const preserveThreadModel =
    input.selectedInstanceId !== null &&
    input.selectedInstanceId !== undefined &&
    input.threadModelSelection?.instanceId === input.selectedInstanceId;
  const baseModel =
    (input.selectedInstanceId
      ? resolveAppModelSelectionForInstance(
          input.selectedInstanceId,
          input.settings,
          input.providers,
          baseModelCandidate,
          {
            preserveUnavailableSelection: preserveThreadModel,
            preserveHiddenSelection: preserveThreadModel && input.threadStarted,
          },
        )
      : null) ??
    // Antigravity has no static model or cross-account catalog fallback.
    (input.selectedProvider === "antigravity" && input.selectedInstanceId ? "" : null) ??
    resolveAppModelSelection(
      input.selectedProvider,
      input.settings,
      input.providers,
      baseModelCandidate,
    ) ??
    normalizeModelSlug(baseModelCandidate, input.selectedProvider) ??
    getDefaultServerModel(input.providers, input.selectedProvider);
  // Look up the instance's saved selection first; fall back to the driver's
  // default instance, whose id is the driver-kind slug.
  const instanceSelection = input.selectedInstanceId
    ? input.draft?.modelSelectionByProvider?.[input.selectedInstanceId]
    : undefined;
  const defaultInstanceSelection =
    input.selectedProvider === "antigravity" &&
    input.selectedInstanceId &&
    input.selectedInstanceId !== defaultInstanceIdForDriver(input.selectedProvider)
      ? undefined
      : input.draft?.modelSelectionByProvider?.[ProviderInstanceId.make(input.selectedProvider)];
  const activeSelection = instanceSelection ?? defaultInstanceSelection;
  const activeSelectionInstanceId = instanceSelection
    ? (input.selectedInstanceId ?? ProviderInstanceId.make(input.selectedProvider))
    : ProviderInstanceId.make(input.selectedProvider);
  const selectedModel = activeSelection?.model
    ? (resolveAppModelSelectionForInstance(
        activeSelectionInstanceId,
        input.settings,
        input.providers,
        activeSelection.model,
        {
          preserveUnavailableSelection: true,
          // The draft names the started conversation's own model: hiding it keeps it here too.
          preserveHiddenSelection:
            input.threadStarted &&
            input.threadModelSelection?.instanceId === activeSelectionInstanceId &&
            input.threadModelSelection.model === activeSelection.model,
        },
      ) ??
      (input.selectedProvider === "antigravity" ? "" : null) ??
      resolveAppModelSelection(
        input.selectedProvider,
        input.settings,
        input.providers,
        activeSelection.model,
      ))
    : baseModel;
  const modelOptions =
    modelSelectionByProviderToOptions(input.draft?.modelSelectionByProvider) ??
    providerSelectionsFromModelSelection(input.threadModelSelection) ??
    providerSelectionsFromModelSelection(input.projectModelSelection) ??
    null;

  return {
    selectedModel,
    modelOptions,
  };
}

function revokeObjectPreviewUrl(previewUrl: string): void {
  if (typeof URL === "undefined") {
    return;
  }
  if (!previewUrl.startsWith("blob:")) {
    return;
  }
  URL.revokeObjectURL(previewUrl);
}

function revokeDraftThreadPreviewUrls(draft: ComposerThreadDraftState | undefined): void {
  if (!draft) {
    return;
  }
  for (const image of draft.images) {
    revokeObjectPreviewUrl(image.previewUrl);
  }
}

function normalizePersistedAttachment(value: unknown): PersistedComposerImageAttachment | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const candidate = value as Record<string, unknown>;
  const id = candidate.id;
  const name = candidate.name;
  const mimeType = candidate.mimeType;
  const sizeBytes = candidate.sizeBytes;
  const dataUrl = candidate.dataUrl;
  if (
    typeof id !== "string" ||
    typeof name !== "string" ||
    typeof mimeType !== "string" ||
    typeof sizeBytes !== "number" ||
    !Number.isFinite(sizeBytes) ||
    typeof dataUrl !== "string" ||
    id.length === 0 ||
    dataUrl.length === 0
  ) {
    return null;
  }
  return {
    id,
    name,
    mimeType,
    sizeBytes,
    dataUrl,
    ...(isPersistedComposerPicture(candidate.picture) ? { picture: candidate.picture } : {}),
  };
}

function normalizePersistedTerminalContextDraft(
  value: unknown,
): PersistedTerminalContextDraft | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const candidate = value as Record<string, unknown>;
  const id = candidate.id;
  const threadId = candidate.threadId;
  const createdAt = candidate.createdAt;
  const lineStart = candidate.lineStart;
  const lineEnd = candidate.lineEnd;
  if (
    typeof id !== "string" ||
    id.length === 0 ||
    typeof threadId !== "string" ||
    threadId.length === 0 ||
    typeof createdAt !== "string" ||
    createdAt.length === 0 ||
    typeof lineStart !== "number" ||
    !Number.isFinite(lineStart) ||
    typeof lineEnd !== "number" ||
    !Number.isFinite(lineEnd)
  ) {
    return null;
  }
  const terminalId = typeof candidate.terminalId === "string" ? candidate.terminalId.trim() : "";
  const terminalLabel =
    typeof candidate.terminalLabel === "string" ? candidate.terminalLabel.trim() : "";
  if (terminalId.length === 0 || terminalLabel.length === 0) {
    return null;
  }
  const normalizedLineStart = Math.max(1, Math.floor(lineStart));
  const normalizedLineEnd = Math.max(normalizedLineStart, Math.floor(lineEnd));
  const kind =
    candidate.kind === "data" || candidate.kind === "design" || candidate.kind === "terminal"
      ? candidate.kind
      : undefined;
  const token = typeof candidate.token === "string" ? candidate.token.trim() : "";
  return {
    id,
    threadId: threadId as ThreadId,
    createdAt,
    terminalId,
    terminalLabel,
    lineStart: normalizedLineStart,
    lineEnd: normalizedLineEnd,
    ...(kind !== undefined ? { kind } : {}),
    ...(token.length > 0 ? { token } : {}),
  };
}

function projectDraftKey(projectRef: ScopedProjectRef): string {
  return scopedProjectKey(projectRef);
}

function logicalProjectDraftKey(logicalProjectKey: string): string {
  return logicalProjectKey.trim();
}

/**
 * Runtime composer storage key for app-facing identities only.
 *
 * Draft sessions are keyed by `DraftId`. Real threads are keyed by
 * `ScopedThreadRef` so environment identity is always preserved.
 */
export function composerTargetKey(target: ScopedThreadRef | DraftId): string {
  if (typeof target === "string") {
    return target.trim();
  }
  return scopedThreadKey(target);
}

type ComposerThreadLookupState = Pick<
  ComposerDraftStoreState,
  "draftsByThreadKey" | "draftThreadsByThreadKey"
>;

function normalizeComposerTarget(
  state: ComposerThreadLookupState,
  target: ComposerThreadTarget,
): ComposerThreadTarget | null {
  if (typeof target === "string") {
    const draftId = target.trim();
    return draftId.length > 0 ? DraftId.make(draftId) : null;
  }
  return target;
}

/** The key a target's draft stands under: a conversation's own, or its draft's until it begins. */
export function resolveComposerDraftKey(
  state: ComposerThreadLookupState,
  target: ComposerThreadTarget,
): string | null {
  const normalizedTarget = normalizeComposerTarget(state, target);
  if (!normalizedTarget) {
    return null;
  }
  if (typeof normalizedTarget !== "string") {
    const scopedKey = composerTargetKey(normalizedTarget);
    if (state.draftsByThreadKey[scopedKey]) {
      return scopedKey;
    }
    for (const [draftId, draftSession] of Object.entries(state.draftThreadsByThreadKey)) {
      if (
        draftSession.environmentId === normalizedTarget.environmentId &&
        draftSession.threadId === normalizedTarget.threadId
      ) {
        return draftId;
      }
    }
    return scopedKey;
  }
  const threadKey = composerTargetKey(normalizedTarget);
  return threadKey.length > 0 ? threadKey : null;
}

function resolveComposerThreadId(
  state: ComposerThreadLookupState,
  target: ComposerThreadTarget,
): ThreadId | null {
  const normalizedTarget = normalizeComposerTarget(state, target);
  if (!normalizedTarget) {
    return null;
  }
  if (typeof normalizedTarget !== "string") {
    return normalizedTarget.threadId;
  }
  return state.draftThreadsByThreadKey[normalizedTarget]?.threadId ?? null;
}

/** An aim is kept by the conversation itself, whether or not its composer holds a draft yet. */
function composerAimKey(target: ComposerThreadTarget): string {
  return typeof target === "string" ? target : composerTargetKey(target);
}

function getComposerDraftState(
  state: Pick<ComposerDraftStoreState, "draftsByThreadKey" | "draftThreadsByThreadKey">,
  target: ComposerThreadTarget,
): ComposerThreadDraftState | null {
  const threadKey = resolveComposerDraftKey(state, target);
  if (!threadKey) {
    return null;
  }
  return state.draftsByThreadKey[threadKey] ?? null;
}

function isComposerThreadKeyInUse(mappings: Record<string, string>, threadKey: string): boolean {
  return Object.values(mappings).includes(threadKey);
}

function toProjectDraftSession(
  draftId: DraftId,
  draftSession: DraftSessionState,
): ProjectDraftSession {
  return {
    draftId,
    ...draftSession,
  };
}

function createDraftThreadState(
  projectRef: ScopedProjectRef,
  threadId: ThreadId,
  logicalProjectKey: string,
  existingThread: DraftThreadState | undefined,
  options?: {
    threadId?: ThreadId;
    branch?: string | null;
    worktreePath?: string | null;
    createdAt?: string;
    runtimeMode?: RuntimeMode;
  },
): DraftThreadState {
  // A project change (including switching environments within a logical
  // project) invalidates machine-specific context: the branch may not exist
  // there and the worktree path certainly doesn't.
  const projectChanged =
    existingThread !== undefined &&
    (existingThread.environmentId !== projectRef.environmentId ||
      existingThread.projectId !== projectRef.projectId);
  const nextWorktreePath =
    options?.worktreePath === undefined
      ? projectChanged
        ? null
        : (existingThread?.worktreePath ?? null)
      : (options.worktreePath ?? null);
  const nextBranch =
    options?.branch === undefined
      ? projectChanged
        ? null
        : (existingThread?.branch ?? null)
      : (options.branch ?? null);
  return {
    threadId,
    environmentId: projectRef.environmentId,
    projectId: projectRef.projectId,
    logicalProjectKey,
    createdAt: options?.createdAt ?? existingThread?.createdAt ?? new Date().toISOString(),
    runtimeMode: options?.runtimeMode ?? existingThread?.runtimeMode ?? DEFAULT_RUNTIME_MODE,
    branch: nextBranch,
    worktreePath: nextWorktreePath,
    promotedTo: null,
  };
}

function scopedThreadRefsEqual(
  left: ScopedThreadRef | null | undefined,
  right: ScopedThreadRef | null | undefined,
): boolean {
  if (!left || !right) {
    return left === right;
  }
  return left.environmentId === right.environmentId && left.threadId === right.threadId;
}

function isDraftThreadPromoting(draftThread: DraftThreadState | null | undefined): boolean {
  return draftThread?.promotedTo !== null && draftThread?.promotedTo !== undefined;
}

function draftThreadsEqual(left: DraftThreadState | undefined, right: DraftThreadState): boolean {
  return (
    !!left &&
    left.threadId === right.threadId &&
    left.environmentId === right.environmentId &&
    left.projectId === right.projectId &&
    left.logicalProjectKey === right.logicalProjectKey &&
    left.createdAt === right.createdAt &&
    left.runtimeMode === right.runtimeMode &&
    left.branch === right.branch &&
    left.worktreePath === right.worktreePath &&
    scopedThreadRefsEqual(left.promotedTo, right.promotedTo)
  );
}

function removeDraftThreadReferences(
  state: Pick<
    ComposerDraftStoreState,
    | "draftThreadsByThreadKey"
    | "draftsByThreadKey"
    | "logicalProjectDraftThreadKeyByLogicalProjectKey"
  >,
  threadKey: string,
  promotedTo?: ScopedThreadRef,
): Pick<
  ComposerDraftStoreState,
  | "draftThreadsByThreadKey"
  | "draftsByThreadKey"
  | "logicalProjectDraftThreadKeyByLogicalProjectKey"
> {
  const nextLogicalMappings = Object.fromEntries(
    Object.entries(state.logicalProjectDraftThreadKeyByLogicalProjectKey).filter(
      ([, draftThreadKey]) => draftThreadKey !== threadKey,
    ),
  ) as Record<string, string>;
  const { [threadKey]: _removedDraftThread, ...restDraftThreadsByThreadKey } =
    state.draftThreadsByThreadKey;
  const { [threadKey]: removedComposerDraft, ...restDraftsByThreadKey } = state.draftsByThreadKey;
  if (
    promotedTo &&
    removedComposerDraft &&
    (removedComposerDraft.pendingSends?.length || composerDraftHasUserContent(removedComposerDraft))
  ) {
    const destination = composerTargetKey(promotedTo);
    const current = restDraftsByThreadKey[destination];
    restDraftsByThreadKey[destination] = current
      ? {
          ...removedComposerDraft,
          ...current,
          pendingSends: [
            ...(removedComposerDraft.pendingSends ?? []),
            ...(current.pendingSends ?? []),
          ],
          ...joinComposerContent(removedComposerDraft, current),
        }
      : removedComposerDraft;
  } else {
    revokeDraftThreadPreviewUrls(removedComposerDraft);
  }
  return {
    draftsByThreadKey: restDraftsByThreadKey,
    draftThreadsByThreadKey: restDraftThreadsByThreadKey,
    logicalProjectDraftThreadKeyByLogicalProjectKey: nextLogicalMappings,
  };
}

function normalizePersistedDraftThreads(
  rawDraftThreadsByThreadKey: unknown,
  rawLogicalProjectDraftThreadKeyByLogicalProjectKey: unknown,
): Pick<
  PersistedComposerDraftStoreState,
  "draftThreadsByThreadKey" | "logicalProjectDraftThreadKeyByLogicalProjectKey"
> {
  const draftThreadsByThreadKey: Record<string, PersistedDraftThreadState> = {};
  if (rawDraftThreadsByThreadKey && typeof rawDraftThreadsByThreadKey === "object") {
    for (const [threadKey, rawDraftThread] of Object.entries(
      rawDraftThreadsByThreadKey as Record<string, unknown>,
    )) {
      if (threadKey.length === 0 || !rawDraftThread || typeof rawDraftThread !== "object") {
        continue;
      }
      const candidateDraftThread = rawDraftThread as Record<string, unknown>;
      const parsedThreadRef = parseScopedThreadKey(threadKey);
      const threadId =
        parsedThreadRef?.threadId ??
        (typeof candidateDraftThread.threadId === "string" &&
        candidateDraftThread.threadId.length > 0
          ? (candidateDraftThread.threadId as ThreadId)
          : (threadKey as ThreadId));
      const environmentId =
        parsedThreadRef?.environmentId ??
        (typeof candidateDraftThread.environmentId === "string" &&
        candidateDraftThread.environmentId.length > 0
          ? (candidateDraftThread.environmentId as EnvironmentId)
          : undefined);
      const projectId = candidateDraftThread.projectId;
      const createdAt = candidateDraftThread.createdAt;
      const branch = candidateDraftThread.branch;
      const worktreePath = candidateDraftThread.worktreePath;
      const normalizedWorktreePath = typeof worktreePath === "string" ? worktreePath : null;
      const promotedToCandidate = candidateDraftThread.promotedTo;
      const promotedToRecord =
        promotedToCandidate && typeof promotedToCandidate === "object"
          ? (promotedToCandidate as Record<string, unknown>)
          : null;
      const promotedTo =
        promotedToRecord &&
        typeof promotedToRecord.environmentId === "string" &&
        promotedToRecord.environmentId.length > 0 &&
        typeof promotedToRecord.threadId === "string" &&
        promotedToRecord.threadId.length > 0
          ? scopeThreadRef(
              promotedToRecord.environmentId as EnvironmentId,
              promotedToRecord.threadId as ThreadId,
            )
          : null;
      if (typeof projectId !== "string" || projectId.length === 0 || environmentId === undefined) {
        continue;
      }
      draftThreadsByThreadKey[threadKey] = {
        threadId,
        environmentId,
        projectId: projectId as ProjectId,
        logicalProjectKey:
          typeof candidateDraftThread.logicalProjectKey === "string" &&
          candidateDraftThread.logicalProjectKey.length > 0
            ? candidateDraftThread.logicalProjectKey
            : parsedThreadRef
              ? projectDraftKey(scopeProjectRef(environmentId, projectId as ProjectId))
              : threadKey,
        createdAt:
          typeof createdAt === "string" && createdAt.length > 0
            ? createdAt
            : new Date().toISOString(),
        runtimeMode: isRuntimeMode(candidateDraftThread.runtimeMode)
          ? candidateDraftThread.runtimeMode
          : DEFAULT_RUNTIME_MODE,
        branch: typeof branch === "string" ? branch : null,
        worktreePath: normalizedWorktreePath,
        promotedTo,
      };
    }
  }

  // The map is keyed by the *logical* project key — a repository identity or
  // `environment:workspaceRoot` — which is not a project ref and is never
  // parsed as one.
  const logicalProjectDraftThreadKeyByLogicalProjectKey: Record<string, string> = {};
  if (
    rawLogicalProjectDraftThreadKeyByLogicalProjectKey &&
    typeof rawLogicalProjectDraftThreadKeyByLogicalProjectKey === "object"
  ) {
    for (const [logicalProjectKey, threadKey] of Object.entries(
      rawLogicalProjectDraftThreadKeyByLogicalProjectKey as Record<string, unknown>,
    )) {
      if (typeof threadKey === "string" && threadKey.length > 0) {
        logicalProjectDraftThreadKeyByLogicalProjectKey[logicalProjectKey] = threadKey;
      }
    }
  }

  return { draftThreadsByThreadKey, logicalProjectDraftThreadKeyByLogicalProjectKey };
}

function normalizePersistedDrafts(
  rawDraftMap: unknown,
): PersistedComposerDraftStoreState["draftsByThreadKey"] {
  if (!rawDraftMap || typeof rawDraftMap !== "object") {
    return {};
  }

  const nextDraftsByThreadKey: Record<string, PersistedComposerThreadDraftState> = {};
  for (const [threadKey, draftValue] of Object.entries(rawDraftMap as Record<string, unknown>)) {
    if (threadKey.length === 0) {
      continue;
    }
    if (!draftValue || typeof draftValue !== "object") {
      continue;
    }
    const draftCandidate = draftValue as PersistedComposerThreadDraftState;
    const pendingSends = Array.isArray(draftCandidate.pendingSends)
      ? draftCandidate.pendingSends.map(withoutOldSendBack).filter(isPersistedPendingSend)
      : [];
    const promptCandidate = typeof draftCandidate.prompt === "string" ? draftCandidate.prompt : "";
    const attachments = Array.isArray(draftCandidate.attachments)
      ? draftCandidate.attachments.flatMap((entry) => {
          const normalized = normalizePersistedAttachment(entry);
          return normalized ? [normalized] : [];
        })
      : [];
    const terminalContexts = Array.isArray(draftCandidate.terminalContexts)
      ? draftCandidate.terminalContexts.flatMap((entry) => {
          const normalized = normalizePersistedTerminalContextDraft(entry);
          return normalized ? [normalized] : [];
        })
      : [];
    const reviewComments = Array.isArray(draftCandidate.reviewComments)
      ? draftCandidate.reviewComments.filter(isReviewCommentContext)
      : [];
    const runtimeMode = isRuntimeMode(draftCandidate.runtimeMode)
      ? draftCandidate.runtimeMode
      : null;
    const pictureIds =
      Array.isArray(draftCandidate.pictureIds) &&
      draftCandidate.pictureIds.every((id) => typeof id === "string")
        ? draftCandidate.pictureIds
        : undefined;
    const restored = restorePicturePlaces(
      ensureInlineTerminalContextPlaceholders(promptCandidate, terminalContexts.length),
      pictureIds,
      attachments,
    );
    const fileIds =
      Array.isArray(draftCandidate.fileIds) &&
      draftCandidate.fileIds.every((id) => typeof id === "string")
        ? draftCandidate.fileIds
        : undefined;
    const keptFiles = Array.isArray(draftCandidate.files)
      ? draftCandidate.files.flatMap((entry) => {
          const normalized = normalizePersistedComposerFile(entry);
          return normalized ? [normalized] : [];
        })
      : [];
    const restoredFiles = restoreFilePlaces(
      ensureInlinePicturePlaceholders(restored.prompt, restored.attachments.length),
      fileIds,
      keptFiles,
    );
    const prompt = restoredFiles.prompt;
    const modelSelectionByProvider =
      draftCandidate.modelSelectionByProvider &&
      typeof draftCandidate.modelSelectionByProvider === "object"
        ? (draftCandidate.modelSelectionByProvider as Partial<
            Record<ProviderInstanceId, ModelSelection>
          >)
        : {};
    const activeProvider = normalizeProviderInstanceId(draftCandidate.activeProvider);

    const hasModelData =
      Object.keys(modelSelectionByProvider).length > 0 || activeProvider !== null;
    const task = standingTask(draftCandidate.task);
    if (
      pendingSends.length === 0 &&
      task === undefined &&
      promptCandidate.length === 0 &&
      attachments.length === 0 &&
      terminalContexts.length === 0 &&
      reviewComments.length === 0 &&
      !hasModelData &&
      !runtimeMode
    ) {
      continue;
    }
    const wordsBack = Array.isArray(draftCandidate.wordsBack)
      ? draftCandidate.wordsBack.filter((id) => typeof id === "string")
      : [];
    nextDraftsByThreadKey[threadKey] = {
      ...(pendingSends.length > 0 ? { pendingSends } : {}),
      ...(wordsBack.length > 0 ? { wordsBack } : {}),
      ...(task === undefined ? {} : { task }),
      prompt,
      attachments: restored.attachments,
      ...(restoredFiles.files.length > 0 ? { files: restoredFiles.files } : {}),
      ...(terminalContexts.length > 0 ? { terminalContexts } : {}),
      ...(reviewComments.length > 0 ? { reviewComments } : {}),
      ...(hasModelData
        ? {
            modelSelectionByProvider: compactModelSelectionByProvider(modelSelectionByProvider),
            activeProvider,
          }
        : {}),
      ...(runtimeMode ? { runtimeMode } : {}),
    };
  }

  return nextDraftsByThreadKey;
}

const EMPTY_CONTENT: ComposerContent = {
  prompt: "",
  images: [],
  nonPersistedImageIds: [],
  persistedAttachments: [],
  files: [],
  terminalContexts: [],
  reviewComments: [],
};

/** An image sent before its original was back (`bringOriginalsBack`) is the same image after it. */
const sameImageAsSent = (
  image: ComposerImageAttachment,
  now: ComposerImageAttachment | undefined,
): boolean =>
  image.id === now?.id &&
  image.file === now.file &&
  (image.picture?.keepOriginal === now.picture?.keepOriginal ||
    (image.picture?.source === null && now.picture?.source !== null)) &&
  Equal.equals(image.picture?.crop, now.picture?.crop) &&
  Equal.equals(image.picture?.marks, now.picture?.marks);

/**
 * What the composer holds beyond what was sent from it. Words changed within the sent ones cannot
 * be told apart from them, nor can a picture edited since, so there the whole composer stays.
 */
function contentAddedSince(sent: ComposerContent, now: ComposerContent): ComposerContent {
  type Placed = "files" | "terminalContexts";
  const startsWithSent = (part: Placed) =>
    sent[part].every(({ id }, index) => now[part][index]?.id === id);
  const { prompt, images, nonPersistedImageIds, persistedAttachments, files } = now;
  const { terminalContexts, reviewComments } = now;
  if (
    !prompt.startsWith(sent.prompt) ||
    !sent.images.every((image, index) => sameImageAsSent(image, now.images[index])) ||
    !startsWithSent("files") ||
    !startsWithSent("terminalContexts")
  )
    return {
      prompt,
      images,
      nonPersistedImageIds,
      persistedAttachments,
      files,
      terminalContexts,
      reviewComments,
    };
  const added = images.slice(sent.images.length);
  const isAdded = (id: string) => added.some((image) => image.id === id);
  return {
    prompt: prompt.slice(sent.prompt.length).trimStart(),
    images: added,
    nonPersistedImageIds: nonPersistedImageIds.filter(isAdded),
    persistedAttachments: persistedAttachments.filter(({ id }) => isAdded(id)),
    files: files.slice(sent.files.length),
    terminalContexts: terminalContexts.slice(sent.terminalContexts.length),
    reviewComments: reviewComments.filter(
      ({ id }) => !sent.reviewComments.some((c) => c.id === id),
    ),
  };
}

function joinComposerContent(first: ComposerContent, second: ComposerContent): ComposerContent {
  return {
    prompt: [first.prompt, second.prompt].filter(Boolean).join("\n\n"),
    images: [...first.images, ...second.images],
    persistedAttachments: [...first.persistedAttachments, ...second.persistedAttachments],
    nonPersistedImageIds: [...first.nonPersistedImageIds, ...second.nonPersistedImageIds],
    files: [...first.files, ...second.files],
    terminalContexts: [...first.terminalContexts, ...second.terminalContexts],
    reviewComments: [...first.reviewComments, ...second.reviewComments],
  };
}

/**
 * A draft as storage has it: a picture or file that came back and only this page has yet is its
 * label there, in its place, so a page closed before it is stored can read it again into it.
 */
function withLabelsOfUnstored(draft: ComposerContent): ComposerContent {
  const stored = new Set(draft.persistedAttachments.map(({ id }) => id));
  const images = draft.images.filter(({ id, standsFor }) => !standsFor || stored.has(id));
  const files = draft.files.filter(({ uploaded, standsFor }) => !standsFor || uploaded !== null);
  if (images.length === draft.images.length && files.length === draft.files.length) return draft;
  const pictures = draft.images.values();
  const attached = draft.files.values();
  const chars = [...draft.prompt];
  const prompt = chars
    .map((char, at) => {
      const one =
        char === INLINE_PICTURE_PLACEHOLDER
          ? pictures.next().value
          : char === INLINE_FILE_PLACEHOLDER
            ? attached.next().value
            : undefined;
      if (!one?.standsFor || images.some(({ id }) => id === one.id)) return char;
      if (files.some(({ id }) => id === one.id)) return char;
      const before = at === 0 || chars[at - 1] === "\n" ? "" : "\n";
      const after = at === chars.length - 1 || chars[at + 1] === "\n" ? "" : "\n";
      return `${before}${one.standsFor}${after}`;
    })
    .join("");
  return { ...draft, prompt, images, files };
}

function persistedComposerContent(draft: ComposerContent) {
  return {
    prompt: draft.prompt,
    attachments: draft.persistedAttachments,
    ...(draft.images.length > 0 ? { pictureIds: draft.images.map((image) => image.id) } : {}),
    ...(draft.files.length > 0
      ? {
          files: persistedComposerFiles(draft.files),
          fileIds: draft.files.map((file) => file.id),
        }
      : {}),
    ...(draft.terminalContexts.length > 0
      ? {
          // What the canvas points at stands for this visit: its words are not kept, so it is not.
          terminalContexts: inlineContexts(draft.terminalContexts).map((context) => ({
            id: context.id,
            threadId: context.threadId,
            createdAt: context.createdAt,
            terminalId: context.terminalId,
            terminalLabel: context.terminalLabel,
            lineStart: context.lineStart,
            lineEnd: context.lineEnd,
            ...(context.kind !== undefined ? { kind: context.kind } : {}),
            ...(context.token !== undefined ? { token: context.token } : {}),
          })),
        }
      : {}),
    ...(draft.reviewComments.length > 0
      ? {
          reviewComments: draft.reviewComments.map((comment) => ({ ...comment })),
        }
      : {}),
  };
}

/** Whether an aim is out with one of its conversation's messages, which is saved with it. */
const isOut = (
  { draftsByThreadKey }: Pick<ComposerDraftStoreState, "draftsByThreadKey">,
  about: ComposerAimAbout,
): boolean =>
  Object.values(draftsByThreadKey).some((draft) =>
    draft.pendingSends?.some((send) => send.about === about && send.phase !== "failed"),
  );

/** An aim as storage has it; one this build cannot read is none. */
function storedAim(value: unknown): ComposerAim | undefined {
  if (!value || typeof value !== "object" || !("about" in value)) return undefined;
  const { about, sendsBack } = value as { readonly about: unknown; readonly sendsBack?: unknown };
  if (!isAimedAt(about)) return undefined;
  return isChangeSendBack(sendsBack) ? { about, sendsBack } : { about };
}

/** Select the persisted draft fields when the storage write is ready to flush. */
export function partializeComposerDraftStoreState(
  state: ComposerDraftStoreState,
): PersistedComposerDraftStoreState {
  // Draft sessions worth persisting: mapped (a new-thread flow targets
  // them), promoting (mid-send), or holding real user content (they back a
  // sidebar row). Everything else is a zombie — and its composer blob must
  // be dropped WITH it, or model/mode-only entries would persist forever
  // keyed to a session that no longer exists.
  const mappedDraftKeys = new Set(
    Object.values(state.logicalProjectDraftThreadKeyByLogicalProjectKey),
  );
  const keptSessionKeys = new Set(
    Object.entries(state.draftThreadsByThreadKey)
      .filter(
        ([threadKey, draftThread]) =>
          mappedDraftKeys.has(threadKey) ||
          isDraftThreadPromoting(draftThread) ||
          (state.draftsByThreadKey[threadKey]?.pendingSends?.length ?? 0) > 0 ||
          composerDraftHasUserContent(state.draftsByThreadKey[threadKey]),
      )
      .map(([threadKey]) => threadKey),
  );
  const persistedDraftsByThreadKey: DeepMutable<
    PersistedComposerDraftStoreState["draftsByThreadKey"]
  > = {};
  for (const [threadKey, draft] of Object.entries(state.draftsByThreadKey)) {
    if (typeof threadKey !== "string" || threadKey.length === 0) {
      continue;
    }
    // Composer content keyed to a dropped draft session goes with it.
    // Server-thread keys have no session entry and are unaffected.
    if (state.draftThreadsByThreadKey[threadKey] !== undefined && !keptSessionKeys.has(threadKey)) {
      continue;
    }
    const hasModelData =
      Object.keys(draft.modelSelectionByProvider).length > 0 || draft.activeProvider !== null;
    if (
      !draft.pendingSends?.length &&
      draft.task === undefined &&
      draft.prompt.length === 0 &&
      draft.persistedAttachments.length === 0 &&
      draft.terminalContexts.length === 0 &&
      draft.reviewComments.length === 0 &&
      !hasModelData &&
      draft.runtimeMode === null
    ) {
      continue;
    }
    const persistedDraft: DeepMutable<PersistedComposerThreadDraftState> = {
      ...persistedComposerContent(withLabelsOfUnstored(draft)),
      ...(draft.pendingSends?.length
        ? {
            pendingSends: draft.pendingSends.map((send) => ({
              messageId: send.messageId,
              ...persistedComposerContent(send.content),
              ...(send.about === undefined ? {} : { about: send.about }),
              ...(send.sendsBack === undefined ? {} : { sendsBack: send.sendsBack }),
              ...(send.messageKey === undefined ? {} : { messageKey: send.messageKey }),
            })),
          }
        : {}),
      ...(draft.wordsBack?.length ? { wordsBack: [...draft.wordsBack] } : {}),
      ...(draft.task === undefined ? {} : { task: draft.task }),
      ...(hasModelData
        ? {
            modelSelectionByProvider: compactModelSelectionByProvider(
              draft.modelSelectionByProvider,
            ),
            activeProvider: draft.activeProvider,
          }
        : {}),
      ...(draft.runtimeMode ? { runtimeMode: draft.runtimeMode } : {}),
    };
    persistedDraftsByThreadKey[threadKey] = persistedDraft;
  }
  const persistedDraftThreadsByThreadKey: DeepMutable<
    PersistedComposerDraftStoreState["draftThreadsByThreadKey"]
  > = {};
  for (const [threadKey, draftThread] of Object.entries(state.draftThreadsByThreadKey)) {
    if (!keptSessionKeys.has(threadKey)) {
      continue;
    }
    persistedDraftThreadsByThreadKey[threadKey] = draftThread;
  }
  const aims = Object.entries(state.aimsByThreadKey).filter(
    ([threadKey, { about }]) =>
      // A new conversation's aim goes with its session.
      (parseScopedThreadKey(threadKey) !== null || keptSessionKeys.has(threadKey)) &&
      !isOut(state, about),
  );
  return {
    ...(aims.length > 0 ? { aimsByThreadKey: Object.fromEntries(aims) } : {}),
    draftsByThreadKey: persistedDraftsByThreadKey,
    draftThreadsByThreadKey: persistedDraftThreadsByThreadKey,
    logicalProjectDraftThreadKeyByLogicalProjectKey:
      state.logicalProjectDraftThreadKeyByLogicalProjectKey,
    stickyModelSelectionByProvider: compactModelSelectionByProvider(
      state.stickyModelSelectionByProvider,
    ),
    stickyActiveProvider: state.stickyActiveProvider,
  };
}

function normalizeCurrentPersistedComposerDraftStoreState(
  persistedState: unknown,
): PersistedComposerDraftStoreState {
  if (!persistedState || typeof persistedState !== "object") {
    return EMPTY_PERSISTED_DRAFT_STORE_STATE;
  }
  const candidate = persistedState as Partial<
    Record<keyof PersistedComposerDraftStoreState, unknown>
  >;
  const { draftThreadsByThreadKey, logicalProjectDraftThreadKeyByLogicalProjectKey } =
    normalizePersistedDraftThreads(
      candidate.draftThreadsByThreadKey,
      candidate.logicalProjectDraftThreadKeyByLogicalProjectKey,
    );
  const stickyModelSelectionByProvider =
    candidate.stickyModelSelectionByProvider &&
    typeof candidate.stickyModelSelectionByProvider === "object"
      ? (candidate.stickyModelSelectionByProvider as Partial<
          Record<ProviderInstanceId, ModelSelection>
        >)
      : {};
  const aims = Object.entries(
    (candidate.aimsByThreadKey ?? {}) as Readonly<Record<string, unknown>>,
  ).flatMap(([threadKey, value]) => {
    const aim = storedAim(value);
    return aim === undefined ? [] : [[threadKey, aim] as const];
  });
  return {
    ...(aims.length > 0 ? { aimsByThreadKey: Object.fromEntries(aims) } : {}),
    draftsByThreadKey: normalizePersistedDrafts(candidate.draftsByThreadKey),
    draftThreadsByThreadKey,
    logicalProjectDraftThreadKeyByLogicalProjectKey,
    stickyModelSelectionByProvider: compactModelSelectionByProvider(stickyModelSelectionByProvider),
    stickyActiveProvider: normalizeProviderInstanceId(candidate.stickyActiveProvider),
  };
}

const decodePersistedThreadDraft = Schema.decodeUnknownSync(PersistedComposerThreadDraftState);

function readPersistedAttachmentIdsFromStorage(threadKey: string): string[] {
  if (threadKey.length === 0) {
    return [];
  }
  try {
    const stored = accountEntryStorage.readEntry(
      COMPOSER_DRAFT_STORAGE_KEY,
      "draftsByThreadKey",
      threadKey,
    );
    if (stored === null) {
      return [];
    }
    return decodePersistedThreadDraft(stored).attachments.map((attachment) => attachment.id);
  } catch {
    return [];
  }
}

function verifyPersistedAttachments(
  threadKey: string,
  attachments: PersistedComposerImageAttachment[],
  set: (
    partial:
      | ComposerDraftStoreState
      | Partial<ComposerDraftStoreState>
      | ((
          state: ComposerDraftStoreState,
        ) => ComposerDraftStoreState | Partial<ComposerDraftStoreState>),
    replace?: false,
  ) => void,
): void {
  let persistedIdSet = new Set<string>();
  try {
    composerDebouncedStorage.flush();
    persistedIdSet = new Set(readPersistedAttachmentIdsFromStorage(threadKey));
  } catch {
    persistedIdSet = new Set();
  }
  set((state) => {
    const current = state.draftsByThreadKey[threadKey];
    if (!current) {
      return state;
    }
    const imageIdSet = new Set(current.images.map((image) => image.id));
    const persistedAttachments = attachments.filter(
      (attachment) => imageIdSet.has(attachment.id) && persistedIdSet.has(attachment.id),
    );
    const nonPersistedImageIds: string[] = [];
    for (const image of current.images) {
      if (!persistedIdSet.has(image.id)) {
        nonPersistedImageIds.push(image.id);
      }
    }
    const nextDraft: ComposerThreadDraftState = {
      ...current,
      persistedAttachments,
      nonPersistedImageIds,
    };
    const nextDraftsByThreadKey = { ...state.draftsByThreadKey };
    if (shouldRemoveDraft(nextDraft)) {
      delete nextDraftsByThreadKey[threadKey];
    } else {
      nextDraftsByThreadKey[threadKey] = nextDraft;
    }
    return { draftsByThreadKey: nextDraftsByThreadKey };
  });
}

function hydratePersistedComposerImageAttachment(
  attachment: PersistedComposerImageAttachment,
): File | null {
  const commaIndex = attachment.dataUrl.indexOf(",");
  const header = commaIndex === -1 ? attachment.dataUrl : attachment.dataUrl.slice(0, commaIndex);
  const payload = commaIndex === -1 ? "" : attachment.dataUrl.slice(commaIndex + 1);
  if (payload.length === 0) {
    return null;
  }
  try {
    const isBase64 = header.includes(";base64");
    if (!isBase64) {
      const decodedText = decodeURIComponent(payload);
      const inferredMimeType =
        header.startsWith("data:") && header.includes(";")
          ? header.slice("data:".length, header.indexOf(";"))
          : attachment.mimeType;
      return new File([decodedText], attachment.name, {
        type: inferredMimeType || attachment.mimeType,
      });
    }
    const binary = atob(payload);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return new File([bytes], attachment.name, { type: attachment.mimeType });
  } catch {
    return null;
  }
}

/**
 * What a draft's images save for a reload, in the draft's order: each read
 * as a data URL, or, when its file cannot be read, as it was saved before
 * (an image never saved is left out).
 */
export async function persistableImageAttachments(
  images: ReadonlyArray<ComposerImageAttachment>,
  saved: ReadonlyArray<PersistedComposerImageAttachment>,
  readDataUrl: (file: File) => Promise<string>,
): Promise<PersistedComposerImageAttachment[]> {
  const savedById = new Map(saved.map((attachment) => [attachment.id, attachment]));
  const attachments = await Promise.all(
    images.map(async (image): Promise<PersistedComposerImageAttachment | undefined> => {
      const original = savedById.get(image.id)?.picture?.keepOriginal === true;
      try {
        return {
          id: image.id,
          name: image.name,
          mimeType: image.mimeType,
          sizeBytes: image.sizeBytes,
          dataUrl: await readDataUrl(image.file),
          ...(image.picture
            ? {
                picture: {
                  ...persistedPicture(image.picture),
                  // Its original is not back: whether it goes stands as it was saved.
                  ...(image.picture.source === null && original ? { keepOriginal: true } : {}),
                },
              }
            : {}),
        };
      } catch {
        return savedById.get(image.id);
      }
    }),
  );
  return attachments.filter((attachment) => attachment !== undefined);
}

export function hydrateImagesFromPersisted(
  attachments: ReadonlyArray<PersistedComposerImageAttachment>,
): ComposerImageAttachment[] {
  return attachments.flatMap((attachment) => {
    const file = hydratePersistedComposerImageAttachment(attachment);
    if (!file) return [];

    return [
      {
        type: "image" as const,
        id: attachment.id,
        name: attachment.name,
        mimeType: attachment.mimeType,
        sizeBytes: attachment.sizeBytes,
        previewUrl: attachment.dataUrl,
        file,
        ...(attachment.picture
          ? {
              picture: {
                ...attachment.picture,
                // A copy that is the pasted file itself is its own original; any other's comes
                // back on its own (`bringOriginalsBack`).
                source: attachment.picture.asPasted ? file : null,
                keepOriginal:
                  attachment.picture.asPasted && attachment.picture.keepOriginal === true,
                preparing: false,
              },
            }
          : {}),
      } satisfies ComposerImageAttachment,
    ];
  });
}

function hydrateComposerContent(
  persistedDraft: PersistedComposerThreadDraftState,
): ComposerContent {
  const pictures = restorePicturePlaces(
    persistedDraft.prompt,
    persistedDraft.pictureIds,
    persistedDraft.attachments,
  );
  const restoredFiles = restoreFilePlaces(
    pictures.prompt,
    persistedDraft.fileIds,
    persistedDraft.files ?? [],
  );
  return {
    prompt: restoredFiles.prompt,
    images: hydrateImagesFromPersisted(pictures.attachments),
    nonPersistedImageIds: [],
    persistedAttachments: pictures.attachments,
    files: hydrateComposerFiles(restoredFiles.files),
    terminalContexts:
      persistedDraft.terminalContexts?.map((context) => ({
        ...context,
        text: "",
      })) ?? [],
    reviewComments: persistedDraft.reviewComments?.map((comment) => ({ ...comment })) ?? [],
  };
}

function toHydratedThreadDraft(
  persistedDraft: PersistedComposerThreadDraftState,
): ComposerThreadDraftState {
  const modelSelectionByProvider: Partial<Record<ProviderInstanceId, ModelSelection>> =
    persistedDraft.modelSelectionByProvider ?? {};
  const activeProvider = normalizeProviderInstanceId(persistedDraft.activeProvider) ?? null;

  return {
    ...hydrateComposerContent(persistedDraft),
    ...(persistedDraft.pendingSends?.length
      ? {
          pendingSends: persistedDraft.pendingSends.map((send) => ({
            messageId: send.messageId,
            content: hydrateComposerContent(send),
            ...(send.about === undefined ? {} : { about: send.about }),
            ...(send.sendsBack === undefined ? {} : { sendsBack: send.sendsBack }),
            ...(send.messageKey === undefined ? {} : { messageKey: send.messageKey }),
            phase: "recovering",
          })),
        }
      : {}),
    ...(persistedDraft.wordsBack?.length ? { wordsBack: persistedDraft.wordsBack } : {}),
    ...(persistedDraft.task === undefined ? {} : { task: persistedDraft.task }),
    modelSelectionByProvider,
    activeProvider,
    runtimeMode: persistedDraft.runtimeMode ?? null,
  };
}

function toHydratedDraftThreadState(
  persistedDraftThread: PersistedDraftThreadState,
): DraftThreadState {
  return {
    threadId: persistedDraftThread.threadId,
    environmentId: persistedDraftThread.environmentId as EnvironmentId,
    projectId: persistedDraftThread.projectId,
    logicalProjectKey:
      persistedDraftThread.logicalProjectKey ??
      projectDraftKey(
        scopeProjectRef(
          persistedDraftThread.environmentId as EnvironmentId,
          persistedDraftThread.projectId,
        ),
      ),
    createdAt: persistedDraftThread.createdAt,
    runtimeMode: persistedDraftThread.runtimeMode,
    branch: persistedDraftThread.branch,
    worktreePath: persistedDraftThread.worktreePath,
    promotedTo: persistedDraftThread.promotedTo
      ? scopeThreadRef(
          persistedDraftThread.promotedTo.environmentId as EnvironmentId,
          persistedDraftThread.promotedTo.threadId as ThreadId,
        )
      : null,
  };
}

const composerDraftStore = create<ComposerDraftStoreState>()(
  persist(
    (setBase, get) => {
      const set = setBase;

      return {
        draftsByThreadKey: {},
        draftThreadsByThreadKey: {},
        logicalProjectDraftThreadKeyByLogicalProjectKey: {},
        sendRequestsByThreadKey: {},
        aimsByThreadKey: {},
        backgroundSubmissionThreadKeys: {},
        stickyModelSelectionByProvider: {},
        stickyActiveProvider: null,
        getComposerDraft: (target) => getComposerDraftState(get(), target),
        getDraftThreadByLogicalProjectKey: (logicalProjectKey) => {
          return get().getDraftSessionByLogicalProjectKey(logicalProjectKey);
        },
        getDraftSessionByLogicalProjectKey: (logicalProjectKey) => {
          const normalizedLogicalProjectKey = logicalProjectDraftKey(logicalProjectKey);
          if (normalizedLogicalProjectKey.length === 0) {
            return null;
          }
          const draftId =
            get().logicalProjectDraftThreadKeyByLogicalProjectKey[normalizedLogicalProjectKey];
          if (!draftId) {
            return null;
          }
          const draftThread = get().draftThreadsByThreadKey[draftId];
          if (!draftThread || isDraftThreadPromoting(draftThread)) {
            return null;
          }
          return toProjectDraftSession(DraftId.make(draftId), draftThread);
        },
        getDraftThreadByProjectRef: (projectRef) => {
          return get().getDraftSessionByProjectRef(projectRef);
        },
        getDraftSessionByProjectRef: (projectRef) => {
          const state = get();
          // Mapped drafts win: a project can also own older unmapped drafts
          // (invested ones left behind by a remap), but "the" draft for a
          // project is the one new-thread flows currently target.
          for (const draftId of Object.values(
            state.logicalProjectDraftThreadKeyByLogicalProjectKey,
          )) {
            const draftThread = state.draftThreadsByThreadKey[draftId];
            if (!draftThread || isDraftThreadPromoting(draftThread)) {
              continue;
            }
            if (
              draftThread.projectId === projectRef.projectId &&
              draftThread.environmentId === projectRef.environmentId
            ) {
              return toProjectDraftSession(DraftId.make(draftId), draftThread);
            }
          }
          for (const [draftId, draftThread] of Object.entries(state.draftThreadsByThreadKey)) {
            if (isDraftThreadPromoting(draftThread)) {
              continue;
            }
            if (
              draftThread.projectId === projectRef.projectId &&
              draftThread.environmentId === projectRef.environmentId
            ) {
              return toProjectDraftSession(DraftId.make(draftId), draftThread);
            }
          }
          return null;
        },
        getDraftSession: (draftId) => get().draftThreadsByThreadKey[draftId] ?? null,
        getDraftSessionByRef: (threadRef) => {
          for (const draftSession of Object.values(get().draftThreadsByThreadKey)) {
            if (
              draftSession.environmentId === threadRef.environmentId &&
              draftSession.threadId === threadRef.threadId
            ) {
              return draftSession;
            }
          }
          return null;
        },
        getDraftThread: (threadRef) => {
          if (typeof threadRef === "string") {
            return get().getDraftSession(DraftId.make(threadRef));
          }
          return get().getDraftSessionByRef(threadRef);
        },
        getDraftThreadByRef: (threadRef) => {
          return get().getDraftSessionByRef(threadRef);
        },
        listDraftThreadKeys: () =>
          Object.values(get().draftThreadsByThreadKey).map((draftThread) =>
            scopedThreadKey(scopeThreadRef(draftThread.environmentId, draftThread.threadId)),
          ),
        hasDraftThreadsInEnvironment: (environmentId) =>
          Object.values(get().draftThreadsByThreadKey).some(
            (draftThread) => draftThread.environmentId === environmentId,
          ),
        setLogicalProjectDraftThreadId: (logicalProjectKey, projectRef, draftId, options) => {
          const normalizedLogicalProjectKey = logicalProjectDraftKey(logicalProjectKey);
          if (normalizedLogicalProjectKey.length === 0 || draftId.length === 0) {
            return;
          }
          set((state) => {
            const existingThread = state.draftThreadsByThreadKey[draftId];
            const previousThreadKeyForLogicalProject =
              state.logicalProjectDraftThreadKeyByLogicalProjectKey[normalizedLogicalProjectKey];
            const nextDraftThread = createDraftThreadState(
              projectRef,
              options?.threadId ?? existingThread?.threadId ?? ThreadId.make(draftId),
              normalizedLogicalProjectKey,
              existingThread,
              options,
            );
            const hasSameLogicalMapping = previousThreadKeyForLogicalProject === draftId;
            if (hasSameLogicalMapping && draftThreadsEqual(existingThread, nextDraftThread)) {
              return state;
            }
            const nextLogicalProjectDraftThreadKeyByLogicalProjectKey: Record<string, string> = {
              ...state.logicalProjectDraftThreadKeyByLogicalProjectKey,
              [normalizedLogicalProjectKey]: draftId,
            };
            const nextDraftThreadsByThreadKey: Record<string, DraftThreadState> = {
              ...state.draftThreadsByThreadKey,
              [draftId]: nextDraftThread,
            };
            let nextDraftsByThreadKey = state.draftsByThreadKey;
            const previousDraftThread =
              previousThreadKeyForLogicalProject === undefined
                ? undefined
                : nextDraftThreadsByThreadKey[previousThreadKeyForLogicalProject];
            // A remap only collects an empty draft. A draft with content keeps
            // its session by draft id when the project starts another one.
            if (
              previousThreadKeyForLogicalProject &&
              previousThreadKeyForLogicalProject !== draftId &&
              !isComposerThreadKeyInUse(
                nextLogicalProjectDraftThreadKeyByLogicalProjectKey,
                previousThreadKeyForLogicalProject,
              ) &&
              !isDraftThreadPromoting(previousDraftThread) &&
              !state.draftsByThreadKey[previousThreadKeyForLogicalProject]?.pendingSends?.length &&
              !composerDraftHasUserContent(
                state.draftsByThreadKey[previousThreadKeyForLogicalProject],
              )
            ) {
              delete nextDraftThreadsByThreadKey[previousThreadKeyForLogicalProject];
              if (state.draftsByThreadKey[previousThreadKeyForLogicalProject] !== undefined) {
                nextDraftsByThreadKey = { ...state.draftsByThreadKey };
                delete nextDraftsByThreadKey[previousThreadKeyForLogicalProject];
              }
            }
            return {
              draftsByThreadKey: nextDraftsByThreadKey,
              draftThreadsByThreadKey: nextDraftThreadsByThreadKey,
              logicalProjectDraftThreadKeyByLogicalProjectKey:
                nextLogicalProjectDraftThreadKeyByLogicalProjectKey,
            };
          });
        },
        setProjectDraftThreadId: (projectRef, draftId, options) => {
          get().setLogicalProjectDraftThreadId(
            projectDraftKey(projectRef),
            projectRef,
            draftId,
            options,
          );
        },
        setDraftThreadContext: (threadRef, options) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0) {
            return;
          }
          set((state) => {
            const existing = state.draftThreadsByThreadKey[threadKey];
            if (!existing) {
              return state;
            }
            const nextProjectRef = options.projectRef ?? {
              environmentId: existing.environmentId,
              projectId: existing.projectId,
            };
            if (
              nextProjectRef.projectId.length === 0 ||
              nextProjectRef.environmentId.length === 0
            ) {
              return state;
            }
            // Mirrors createDraftThreadState: a project/environment change
            // drops machine-specific context (branch, worktree path).
            const projectChanged =
              nextProjectRef.environmentId !== existing.environmentId ||
              nextProjectRef.projectId !== existing.projectId;
            const nextWorktreePath =
              options.worktreePath === undefined
                ? projectChanged
                  ? null
                  : existing.worktreePath
                : (options.worktreePath ?? null);
            const nextBranch =
              options.branch === undefined
                ? projectChanged
                  ? null
                  : existing.branch
                : (options.branch ?? null);
            const nextDraftThread: DraftThreadState = {
              threadId: existing.threadId,
              environmentId: nextProjectRef.environmentId,
              projectId: nextProjectRef.projectId,
              logicalProjectKey: existing.logicalProjectKey,
              createdAt:
                options.createdAt === undefined
                  ? existing.createdAt
                  : options.createdAt || existing.createdAt,
              runtimeMode: options.runtimeMode ?? existing.runtimeMode,
              branch: nextBranch,
              worktreePath: nextWorktreePath,
              promotedTo: existing.promotedTo ?? null,
            };
            const isUnchanged =
              nextDraftThread.environmentId === existing.environmentId &&
              nextDraftThread.projectId === existing.projectId &&
              nextDraftThread.logicalProjectKey === existing.logicalProjectKey &&
              nextDraftThread.createdAt === existing.createdAt &&
              nextDraftThread.runtimeMode === existing.runtimeMode &&
              nextDraftThread.branch === existing.branch &&
              nextDraftThread.worktreePath === existing.worktreePath &&
              scopedThreadRefsEqual(nextDraftThread.promotedTo, existing.promotedTo);
            if (isUnchanged) {
              return state;
            }
            return {
              draftThreadsByThreadKey: {
                ...state.draftThreadsByThreadKey,
                [threadKey]: nextDraftThread,
              },
            };
          });
        },
        clearProjectDraftThreadId: (projectRef) => {
          set((state) => {
            // A project can own several sessions (invested drafts survive
            // remaps unmapped), so project removal must sweep them all — a
            // leftover would render a sidebar row for a project that no
            // longer exists.
            const matchingThreadKeys = Object.entries(state.draftThreadsByThreadKey)
              .filter(
                ([, draftThread]) =>
                  draftThread.projectId === projectRef.projectId &&
                  draftThread.environmentId === projectRef.environmentId,
              )
              .map(([threadKey]) => threadKey);
            if (matchingThreadKeys.length === 0) {
              return state;
            }
            let nextState = {
              draftsByThreadKey: state.draftsByThreadKey,
              draftThreadsByThreadKey: state.draftThreadsByThreadKey,
              logicalProjectDraftThreadKeyByLogicalProjectKey:
                state.logicalProjectDraftThreadKeyByLogicalProjectKey,
            };
            for (const threadKey of matchingThreadKeys) {
              nextState = removeDraftThreadReferences(nextState, threadKey);
            }
            return nextState;
          });
        },
        clearProjectDraftThreadById: (projectRef, threadRef) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0) {
            return;
          }
          set((state) => {
            const draftThread = state.draftThreadsByThreadKey[threadKey];
            if (
              !draftThread ||
              draftThread.projectId !== projectRef.projectId ||
              draftThread.environmentId !== projectRef.environmentId
            ) {
              return state;
            }
            return removeDraftThreadReferences(state, threadKey);
          });
        },
        markDraftThreadPromoting: (threadRef, promotedTo) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef);
          if (!threadKey) {
            return;
          }
          set((state) => {
            const existing = state.draftThreadsByThreadKey[threadKey];
            if (!existing) {
              return state;
            }
            const nextPromotedTo =
              promotedTo ?? scopeThreadRef(existing.environmentId, existing.threadId);
            if (scopedThreadRefsEqual(existing.promotedTo, nextPromotedTo)) {
              return state;
            }
            return {
              draftThreadsByThreadKey: {
                ...state.draftThreadsByThreadKey,
                [threadKey]: {
                  ...existing,
                  promotedTo: nextPromotedTo,
                },
              },
            };
          });
        },
        finalizePromotedDraftThread: (threadRef) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0) {
            return;
          }
          set((state) => {
            const existing = state.draftThreadsByThreadKey[threadKey];
            if (!existing?.promotedTo) {
              return state;
            }
            return removeDraftThreadReferences(state, threadKey, existing.promotedTo);
          });
        },
        clearDraftThread: (threadRef) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0) {
            return;
          }
          set((state) => {
            const hasDraftThread = state.draftThreadsByThreadKey[threadKey] !== undefined;
            const hasLogicalProjectMapping = Object.values(
              state.logicalProjectDraftThreadKeyByLogicalProjectKey,
            ).includes(threadKey);
            const hasComposerDraft = state.draftsByThreadKey[threadKey] !== undefined;
            if (!hasDraftThread && !hasLogicalProjectMapping && !hasComposerDraft) {
              return state;
            }
            return removeDraftThreadReferences(state, threadKey);
          });
        },
        setStickyModelSelection: (modelSelection) => {
          const normalized = normalizeModelSelection(modelSelection);
          set((state) => {
            if (!normalized) {
              return state;
            }
            const nextMap: Partial<Record<ProviderInstanceId, ModelSelection>> = {
              ...state.stickyModelSelectionByProvider,
              [normalized.instanceId]: normalized,
            };
            if (Equal.equals(state.stickyModelSelectionByProvider, nextMap)) {
              return state.stickyActiveProvider === normalized.instanceId
                ? state
                : { stickyActiveProvider: normalized.instanceId };
            }
            return {
              stickyModelSelectionByProvider: nextMap,
              stickyActiveProvider: normalized.instanceId,
            };
          });
        },
        applyStickyState: (threadRef) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0) {
            return;
          }
          set((state) => {
            const stickyMap = state.stickyModelSelectionByProvider;
            const stickyActiveProvider = state.stickyActiveProvider;
            if (Object.keys(stickyMap).length === 0 && stickyActiveProvider === null) {
              return state;
            }
            const existing = state.draftsByThreadKey[threadKey];
            const base = existing ?? createEmptyThreadDraft();
            const nextMap = { ...base.modelSelectionByProvider };
            for (const [provider, selection] of Object.entries(stickyMap)) {
              if (selection) {
                // Iteration key comes from the instance-keyed sticky map,
                // so coerce the string back to `ProviderInstanceId` for
                // the typed lookup.
                const instanceKey = provider as ProviderInstanceId;
                const current = nextMap[instanceKey];
                // The remembered traits belong to the remembered model: a draft already on another
                // model keeps its own. The effort is the model's default, never the memory's.
                nextMap[instanceKey] =
                  current !== undefined && current.model !== selection.model
                    ? current
                    : selectionWithoutEffort(selection);
              }
            }
            if (
              Equal.equals(base.modelSelectionByProvider, nextMap) &&
              base.activeProvider === stickyActiveProvider
            ) {
              return state;
            }
            const nextDraft: ComposerThreadDraftState = {
              ...base,
              modelSelectionByProvider: nextMap,
              activeProvider: stickyActiveProvider,
            };
            const nextDraftsByThreadKey = { ...state.draftsByThreadKey };
            if (shouldRemoveDraft(nextDraft)) {
              delete nextDraftsByThreadKey[threadKey];
            } else {
              nextDraftsByThreadKey[threadKey] = nextDraft;
            }
            return { draftsByThreadKey: nextDraftsByThreadKey };
          });
        },
        requestSend: (threadRef, prompt, ids) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0) return false;
          const typed = get().getComposerDraft(threadRef)?.prompt.trim() ?? "";
          if (!prompt.includes(typed)) {
            if (!typed.includes(prompt.trim())) get().setPrompt(threadRef, `${typed}\n\n${prompt}`);
            return false;
          }
          get().setPrompt(threadRef, prompt);
          const request: ComposerSendRequest = ids === undefined ? { prompt } : { prompt, ids };
          set((state) => ({
            sendRequestsByThreadKey: { ...state.sendRequestsByThreadKey, [threadKey]: request },
          }));
          return true;
        },

        takeSendRequest: (threadRef) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0) return null;
          const pending = get().sendRequestsByThreadKey[threadKey];
          if (pending === undefined) return null;
          set((state) => {
            const next = { ...state.sendRequestsByThreadKey };
            delete next[threadKey];
            return { sendRequestsByThreadKey: next };
          });
          return pending;
        },

        withdrawSendRequest: (messageId) => {
          const requests = get().sendRequestsByThreadKey;
          const threadKey = Object.keys(requests).find(
            (key) => requests[key]?.ids?.messageId === messageId,
          );
          if (threadKey === undefined) return false;
          set((state) => {
            const next = { ...state.sendRequestsByThreadKey };
            delete next[threadKey];
            return { sendRequestsByThreadKey: next };
          });
          return true;
        },

        aimComposer: (threadRef, about, sendsBack) => {
          const threadKey = composerAimKey(threadRef);
          const aim = sendsBack === undefined ? { about } : { about, sendsBack };
          set((state) => ({ aimsByThreadKey: { ...state.aimsByThreadKey, [threadKey]: aim } }));
        },

        clearComposerAim: (threadRef) => {
          const threadKey = composerAimKey(threadRef);
          if (!(threadKey in get().aimsByThreadKey)) return;
          set((state) => {
            const next = { ...state.aimsByThreadKey };
            delete next[threadKey];
            return { aimsByThreadKey: next };
          });
        },

        getComposerAim: (threadRef) => get().aimsByThreadKey[composerAimKey(threadRef)]?.about,

        getComposerAimBack: (threadRef) =>
          get().aimsByThreadKey[composerAimKey(threadRef)]?.sendsBack,

        setPrompt: (threadRef, prompt) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0) {
            return;
          }
          set((state) => {
            const current = state.draftsByThreadKey[threadKey];
            const existing = current ?? createEmptyThreadDraft();
            const nextDraft: ComposerThreadDraftState = {
              ...(prompt.trim() === "" ? withoutWordsBack(existing) : existing),
              prompt,
            };
            // The composer writes the prompt it already holds — on a keystroke
            // that changes nothing, on every render that syncs the editor, and
            // on the empty write after a send, when the draft is already gone.
            // Handing back a fresh map for those wakes the subscribers, which
            // write again, and React throws "Maximum update depth exceeded".
            // A draft that stays where it is, or stays away, is no write.
            const draftStays = !shouldRemoveDraft(nextDraft);
            if (existing.prompt === prompt && draftStays === (current !== undefined)) {
              return state;
            }
            const nextDraftsByThreadKey = { ...state.draftsByThreadKey };
            if (shouldRemoveDraft(nextDraft)) {
              delete nextDraftsByThreadKey[threadKey];
            } else {
              nextDraftsByThreadKey[threadKey] = nextDraft;
            }
            return { draftsByThreadKey: nextDraftsByThreadKey };
          });
        },
        setComposerTask: (threadRef, task) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0) return;
          set((state) => {
            const current = state.draftsByThreadKey[threadKey];
            const next = standingTask(typeof task === "function" ? task(current?.task) : task);
            if (next === current?.task) return state;
            const nextDraft = withTask(current ?? createEmptyThreadDraft(), next);
            const draftsByThreadKey = { ...state.draftsByThreadKey };
            if (shouldRemoveDraft(nextDraft)) delete draftsByThreadKey[threadKey];
            else draftsByThreadKey[threadKey] = nextDraft;
            return { draftsByThreadKey };
          });
        },
        markWordsBack: (threadRef, messageIds, there) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          set((state) => {
            const current = state.draftsByThreadKey[threadKey];
            if (current === undefined) return state;
            const others = (current.wordsBack ?? []).filter((id) => !messageIds.includes(id));
            const wordsBack = there ? [...others, ...messageIds] : others;
            return {
              draftsByThreadKey: {
                ...state.draftsByThreadKey,
                [threadKey]: {
                  ...withoutWordsBack(current),
                  ...(wordsBack.length === 0 ? {} : { wordsBack }),
                },
              },
            };
          });
        },
        setTerminalContexts: (threadRef, contexts) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef);
          const threadId = resolveComposerThreadId(get(), threadRef);
          if (!threadKey || !threadId) {
            return;
          }
          const normalizedContexts = normalizeTerminalContextsForThread(threadId, contexts);
          set((state) => {
            const existing = state.draftsByThreadKey[threadKey] ?? createEmptyThreadDraft();
            const nextDraft: ComposerThreadDraftState = {
              ...existing,
              prompt: ensureInlineTerminalContextPlaceholders(
                existing.prompt,
                inlineContexts(normalizedContexts).length,
              ),
              terminalContexts: normalizedContexts,
            };
            const nextDraftsByThreadKey = { ...state.draftsByThreadKey };
            if (shouldRemoveDraft(nextDraft)) {
              delete nextDraftsByThreadKey[threadKey];
            } else {
              nextDraftsByThreadKey[threadKey] = nextDraft;
            }
            return { draftsByThreadKey: nextDraftsByThreadKey };
          });
        },
        clearModelSelection: (threadRef) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          set((state) => {
            const existing = state.draftsByThreadKey[threadKey];
            if (
              !existing ||
              (Object.keys(existing.modelSelectionByProvider).length === 0 &&
                existing.activeProvider === null)
            ) {
              return state;
            }
            const nextDraft: ComposerThreadDraftState = {
              ...existing,
              modelSelectionByProvider: {},
              activeProvider: null,
            };
            const nextDraftsByThreadKey = { ...state.draftsByThreadKey };
            if (shouldRemoveDraft(nextDraft)) {
              delete nextDraftsByThreadKey[threadKey];
            } else {
              nextDraftsByThreadKey[threadKey] = nextDraft;
            }
            return { draftsByThreadKey: nextDraftsByThreadKey };
          });
        },
        setModelSelection: (threadRef, modelSelection, opts) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0) {
            return;
          }
          const normalized = normalizeModelSelection(modelSelection);
          set((state) => {
            const existing = state.draftsByThreadKey[threadKey];
            if (!existing && normalized === null) {
              return state;
            }
            const base = existing ?? createEmptyThreadDraft();
            const nextMap = { ...base.modelSelectionByProvider };
            if (normalized) {
              const current = nextMap[normalized.instanceId];
              if (
                normalized.options !== undefined ||
                opts?.replaceOptions ||
                current?.model !== normalized.model
              ) {
                // A model change starts on the new model's own defaults: the traits picked
                // apply only to the model they were picked on.
                // Explicit options provided (or the caller passed a complete
                // snapshot whose absent options mean "no options") → use the
                // selection as-is.
                nextMap[normalized.instanceId] = normalized as ModelSelection;
              } else {
                // The same model again → keep its options.
                nextMap[normalized.instanceId] = createModelSelection(
                  normalized.instanceId,
                  normalized.model,
                  current?.options,
                );
              }
            }
            const nextActiveProvider = normalized?.instanceId ?? base.activeProvider;
            if (
              Equal.equals(base.modelSelectionByProvider, nextMap) &&
              base.activeProvider === nextActiveProvider
            ) {
              return state;
            }
            const nextDraft: ComposerThreadDraftState = {
              ...base,
              modelSelectionByProvider: nextMap,
              activeProvider: nextActiveProvider,
            };
            const nextDraftsByThreadKey = { ...state.draftsByThreadKey };
            if (shouldRemoveDraft(nextDraft)) {
              delete nextDraftsByThreadKey[threadKey];
            } else {
              nextDraftsByThreadKey[threadKey] = nextDraft;
            }
            return { draftsByThreadKey: nextDraftsByThreadKey };
          });
        },
        setModelOptions: (threadRef, modelOptions) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0) {
            return;
          }
          set((state) => {
            const existing = state.draftsByThreadKey[threadKey];
            if (!existing && (!modelOptions || Object.keys(modelOptions).length === 0)) {
              return state;
            }
            const base = existing ?? createEmptyThreadDraft();
            const nextMap = { ...base.modelSelectionByProvider };
            for (const provider of ["codex", "claudeAgent", "opencode"] as const) {
              if (!modelOptions || !(provider in modelOptions)) continue;
              const opts = modelOptions[provider];
              const driverKind = ProviderDriverKind.make(provider);
              const instanceKey = defaultInstanceIdForDriver(driverKind);
              const current = nextMap[instanceKey];
              if (opts && opts.length > 0) {
                nextMap[instanceKey] = createModelSelection(
                  instanceKey,
                  current?.model ?? DEFAULT_MODEL_BY_PROVIDER[driverKind] ?? DEFAULT_MODEL,
                  opts,
                );
              } else if (current?.options) {
                const { options: _, ...rest } = current;
                nextMap[instanceKey] = rest as ModelSelection;
              }
            }
            if (Equal.equals(base.modelSelectionByProvider, nextMap)) {
              return state;
            }
            const nextDraft: ComposerThreadDraftState = {
              ...base,
              modelSelectionByProvider: nextMap,
            };
            const nextDraftsByThreadKey = { ...state.draftsByThreadKey };
            if (shouldRemoveDraft(nextDraft)) {
              delete nextDraftsByThreadKey[threadKey];
            } else {
              nextDraftsByThreadKey[threadKey] = nextDraft;
            }
            return { draftsByThreadKey: nextDraftsByThreadKey };
          });
        },
        setProviderModelOptions: (threadRef, provider, nextProviderOptions, options) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0) {
            return;
          }
          const normalizedProvider = normalizeProviderDriverKind(provider);
          if (normalizedProvider === null) {
            return;
          }
          const instanceKey = options?.instanceId ?? defaultInstanceIdForDriver(normalizedProvider);
          const fallbackModel =
            normalizeModelSlug(options?.model, normalizedProvider) ??
            DEFAULT_MODEL_BY_PROVIDER[normalizedProvider] ??
            DEFAULT_MODEL;
          const providerOpts =
            nextProviderOptions && nextProviderOptions.length > 0 ? nextProviderOptions : undefined;

          set((state) => {
            const existing = state.draftsByThreadKey[threadKey];
            const base = existing ?? createEmptyThreadDraft();

            // Update the map entry for this provider
            const nextMap = { ...base.modelSelectionByProvider };
            const currentForProvider = nextMap[instanceKey];
            if (providerOpts) {
              nextMap[instanceKey] = createModelSelection(
                instanceKey,
                currentForProvider?.model ?? fallbackModel,
                providerOpts,
              );
            } else if (currentForProvider && (currentForProvider.options?.length ?? 0) > 0) {
              const { options: _, ...rest } = currentForProvider;
              nextMap[instanceKey] = rest as ModelSelection;
            }

            // Handle sticky persistence
            let nextStickyMap = state.stickyModelSelectionByProvider;
            let nextStickyActiveProvider = state.stickyActiveProvider;
            if (options?.persistSticky === true) {
              nextStickyMap = { ...state.stickyModelSelectionByProvider };
              // The pick is remembered on the model it was made on, and only what it changed
              // from that model's defaults: an untouched value is nobody's pick.
              const stickyModel = options.model
                ? fallbackModel
                : (nextStickyMap[instanceKey]?.model ??
                  base.modelSelectionByProvider[instanceKey]?.model ??
                  fallbackModel);
              nextStickyMap[instanceKey] = createModelSelection(
                instanceKey,
                stickyModel,
                changedFromDefaults(options.capabilities, providerOpts),
              );
              nextStickyActiveProvider = options.instanceId
                ? instanceKey
                : (base.activeProvider ?? instanceKey);
            }

            if (
              Equal.equals(base.modelSelectionByProvider, nextMap) &&
              Equal.equals(state.stickyModelSelectionByProvider, nextStickyMap) &&
              state.stickyActiveProvider === nextStickyActiveProvider
            ) {
              return state;
            }

            const nextDraft: ComposerThreadDraftState = {
              ...base,
              ...(options?.instanceId ? { activeProvider: instanceKey } : {}),
              modelSelectionByProvider: nextMap,
            };
            const nextDraftsByThreadKey = { ...state.draftsByThreadKey };
            if (shouldRemoveDraft(nextDraft)) {
              delete nextDraftsByThreadKey[threadKey];
            } else {
              nextDraftsByThreadKey[threadKey] = nextDraft;
            }

            return {
              draftsByThreadKey: nextDraftsByThreadKey,
              ...(options?.persistSticky === true
                ? {
                    stickyModelSelectionByProvider: nextStickyMap,
                    stickyActiveProvider: nextStickyActiveProvider,
                  }
                : {}),
            };
          });
        },
        setRuntimeMode: (threadRef, runtimeMode) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0) {
            return;
          }
          const nextRuntimeMode = isRuntimeMode(runtimeMode) ? runtimeMode : null;
          set((state) => {
            const existing = state.draftsByThreadKey[threadKey];
            if (!existing && nextRuntimeMode === null) {
              return state;
            }
            const base = existing ?? createEmptyThreadDraft();
            if (base.runtimeMode === nextRuntimeMode) {
              return state;
            }
            const nextDraft: ComposerThreadDraftState = {
              ...base,
              runtimeMode: nextRuntimeMode,
            };
            const nextDraftsByThreadKey = { ...state.draftsByThreadKey };
            if (shouldRemoveDraft(nextDraft)) {
              delete nextDraftsByThreadKey[threadKey];
            } else {
              nextDraftsByThreadKey[threadKey] = nextDraft;
            }
            return { draftsByThreadKey: nextDraftsByThreadKey };
          });
        },
        settleRuntimeMode: (threadRef, conversationMode) => {
          const current = get().getComposerDraft(threadRef);
          if (current?.runtimeMode !== conversationMode) return;
          get().setRuntimeMode(threadRef, null);
        },
        addImage: (threadRef, image) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef);
          const threadId = resolveComposerThreadId(get(), threadRef);
          if (!threadKey || !threadId) {
            return;
          }
          get().addImages(typeof threadRef === "string" ? DraftId.make(threadKey) : threadRef, [
            image,
          ]);
        },
        addImages: (threadRef, images) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0 || images.length === 0) {
            return;
          }
          set((state) => {
            const existing = state.draftsByThreadKey[threadKey] ?? createEmptyThreadDraft();
            // An image the draft has is one with its id. Two alike files are two
            // pictures, each with a place of its own in the text.
            const existingIds = new Set(existing.images.map((image) => image.id));
            const acceptedPreviewUrls = new Set(existing.images.map((image) => image.previewUrl));
            const dedupedIncoming: ComposerImageAttachment[] = [];
            for (const image of images) {
              if (existingIds.has(image.id)) {
                // Avoid revoking a blob URL that's still referenced by an accepted image.
                if (!acceptedPreviewUrls.has(image.previewUrl)) {
                  revokeObjectPreviewUrl(image.previewUrl);
                }
                continue;
              }
              dedupedIncoming.push(image);
              existingIds.add(image.id);
              acceptedPreviewUrls.add(image.previewUrl);
            }
            if (dedupedIncoming.length === 0) {
              return state;
            }
            return {
              draftsByThreadKey: {
                ...state.draftsByThreadKey,
                [threadKey]: {
                  ...existing,
                  images: [...existing.images, ...dedupedIncoming],
                },
              },
            };
          });
        },
        insertImage: (threadRef, prompt, image, index) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0) {
            return;
          }
          set((state) => {
            const existing = state.draftsByThreadKey[threadKey] ?? createEmptyThreadDraft();
            if (existing.images.some((entry) => entry.id === image.id)) {
              return state;
            }
            const boundedIndex = Math.max(0, Math.min(existing.images.length, index));
            return {
              draftsByThreadKey: {
                ...state.draftsByThreadKey,
                [threadKey]: {
                  ...existing,
                  prompt,
                  images: [
                    ...existing.images.slice(0, boundedIndex),
                    image,
                    ...existing.images.slice(boundedIndex),
                  ],
                },
              },
            };
          });
        },
        updateImage: (threadRef, image) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          const existing = threadKey ? get().draftsByThreadKey[threadKey] : undefined;
          const previous = existing?.images.find((entry) => entry.id === image.id);
          if (!existing || !previous) {
            revokeObjectPreviewUrl(image.previewUrl);
            return;
          }
          if (previous.previewUrl !== image.previewUrl) {
            revokeObjectPreviewUrl(previous.previewUrl);
          }
          set((state) => {
            const current = state.draftsByThreadKey[threadKey];
            if (!current) {
              return state;
            }
            return {
              draftsByThreadKey: {
                ...state.draftsByThreadKey,
                [threadKey]: {
                  ...current,
                  images: current.images.map((entry) => (entry.id === image.id ? image : entry)),
                },
              },
            };
          });
        },
        syncImages: (threadRef, imageIds, returning = []) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          const existing =
            (threadKey ? get().draftsByThreadKey[threadKey] : undefined) ??
            (threadKey && returning.length > 0 ? createEmptyThreadDraft() : undefined);
          if (!existing) {
            return;
          }
          const byId = new Map([
            ...returning.map((image): [string, ComposerImageAttachment] => [image.id, image]),
            ...existing.images.map((image): [string, ComposerImageAttachment] => [image.id, image]),
          ]);
          const images = imageIds.flatMap((id) => {
            const image = byId.get(id);
            return image ? [image] : [];
          });
          const kept = new Set(images.map((image) => image.id));
          // A returning image the draft did not take lets its preview go.
          for (const image of returning) {
            if (!images.includes(image)) revokeObjectPreviewUrl(image.previewUrl);
          }
          if (
            images.length === existing.images.length &&
            images.every((image, index) => image === existing.images[index])
          ) {
            return;
          }
          for (const image of existing.images) {
            if (!kept.has(image.id)) revokeObjectPreviewUrl(image.previewUrl);
          }
          set((state) => {
            const current =
              state.draftsByThreadKey[threadKey] ??
              (returning.length > 0 ? createEmptyThreadDraft() : undefined);
            if (!current) {
              return state;
            }
            const nextDraft: ComposerThreadDraftState = {
              ...current,
              images,
              nonPersistedImageIds: current.nonPersistedImageIds.filter((id) => kept.has(id)),
              persistedAttachments: current.persistedAttachments.filter((attachment) =>
                kept.has(attachment.id),
              ),
            };
            const nextDraftsByThreadKey = { ...state.draftsByThreadKey };
            if (shouldRemoveDraft(nextDraft)) {
              delete nextDraftsByThreadKey[threadKey];
            } else {
              nextDraftsByThreadKey[threadKey] = nextDraft;
            }
            return { draftsByThreadKey: nextDraftsByThreadKey };
          });
        },
        insertFile: (threadRef, prompt, file, index) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0) return;
          set((state) => {
            const existing = state.draftsByThreadKey[threadKey] ?? createEmptyThreadDraft();
            if (existing.files.some((entry) => entry.id === file.id)) return state;
            const at = Math.max(0, Math.min(existing.files.length, index));
            return {
              draftsByThreadKey: {
                ...state.draftsByThreadKey,
                [threadKey]: {
                  ...existing,
                  prompt,
                  files: [...existing.files.slice(0, at), file, ...existing.files.slice(at)],
                },
              },
            };
          });
        },
        updateFile: (threadRef, file) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0) return;
          set((state) => {
            const current = state.draftsByThreadKey[threadKey];
            if (!current?.files.some((entry) => entry.id === file.id)) return state;
            return {
              draftsByThreadKey: {
                ...state.draftsByThreadKey,
                [threadKey]: {
                  ...current,
                  files: current.files.map((entry) => (entry.id === file.id ? file : entry)),
                },
              },
            };
          });
        },
        syncFiles: (threadRef, fileIds, returning = []) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0) return;
          set((state) => {
            const current =
              state.draftsByThreadKey[threadKey] ??
              (returning.length > 0 ? createEmptyThreadDraft() : undefined);
            if (!current) return state;
            const byId = new Map(
              [...returning, ...current.files].map((file): [string, ComposerFileAttachment] => [
                file.id,
                file,
              ]),
            );
            const files = fileIds.flatMap((id) => {
              const file = byId.get(id);
              return file ? [file] : [];
            });
            if (
              files.length === current.files.length &&
              files.every((file, index) => file === current.files[index])
            ) {
              return state;
            }
            const nextDraft: ComposerThreadDraftState = { ...current, files };
            const nextDraftsByThreadKey = { ...state.draftsByThreadKey };
            if (shouldRemoveDraft(nextDraft)) {
              delete nextDraftsByThreadKey[threadKey];
            } else {
              nextDraftsByThreadKey[threadKey] = nextDraft;
            }
            return { draftsByThreadKey: nextDraftsByThreadKey };
          });
        },
        removeImage: (threadRef, imageId) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0) {
            return;
          }
          const existing = get().draftsByThreadKey[threadKey];
          if (!existing) {
            return;
          }
          const removedImage = existing.images.find((image) => image.id === imageId);
          if (removedImage) {
            revokeObjectPreviewUrl(removedImage.previewUrl);
          }
          set((state) => {
            const current = state.draftsByThreadKey[threadKey];
            if (!current) {
              return state;
            }
            const nextDraft: ComposerThreadDraftState = {
              ...current,
              images: current.images.filter((image) => image.id !== imageId),
              nonPersistedImageIds: current.nonPersistedImageIds.filter((id) => id !== imageId),
              persistedAttachments: current.persistedAttachments.filter(
                (attachment) => attachment.id !== imageId,
              ),
            };
            const nextDraftsByThreadKey = { ...state.draftsByThreadKey };
            if (shouldRemoveDraft(nextDraft)) {
              delete nextDraftsByThreadKey[threadKey];
            } else {
              nextDraftsByThreadKey[threadKey] = nextDraft;
            }
            return { draftsByThreadKey: nextDraftsByThreadKey };
          });
        },
        insertTerminalContext: (threadRef, prompt, context, index) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef);
          const threadId = resolveComposerThreadId(get(), threadRef);
          if (!threadKey || !threadId) {
            return false;
          }
          let inserted = false;
          set((state) => {
            const existing = state.draftsByThreadKey[threadKey] ?? createEmptyThreadDraft();
            const normalizedContext = normalizeTerminalContextForThread(threadId, context);
            if (!normalizedContext) {
              return state;
            }
            const dedupKey = terminalContextDedupKey(normalizedContext);
            if (
              existing.terminalContexts.some((entry) => entry.id === normalizedContext.id) ||
              existing.terminalContexts.some((entry) => terminalContextDedupKey(entry) === dedupKey)
            ) {
              return state;
            }
            inserted = true;
            const boundedIndex = Math.max(0, Math.min(existing.terminalContexts.length, index));
            const nextDraft: ComposerThreadDraftState = {
              ...existing,
              prompt,
              terminalContexts: [
                ...existing.terminalContexts.slice(0, boundedIndex),
                normalizedContext,
                ...existing.terminalContexts.slice(boundedIndex),
              ],
            };
            return {
              draftsByThreadKey: {
                ...state.draftsByThreadKey,
                [threadKey]: nextDraft,
              },
            };
          });
          return inserted;
        },
        addTerminalContext: (threadRef, context) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef);
          const threadId = resolveComposerThreadId(get(), threadRef);
          if (!threadKey || !threadId) {
            return;
          }
          get().addTerminalContexts(
            typeof threadRef === "string" ? DraftId.make(threadKey) : threadRef,
            [context],
          );
        },
        addTerminalContexts: (threadRef, contexts) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef);
          const threadId = resolveComposerThreadId(get(), threadRef);
          if (!threadKey || !threadId || contexts.length === 0) {
            return;
          }
          set((state) => {
            const existing = state.draftsByThreadKey[threadKey] ?? createEmptyThreadDraft();
            const acceptedContexts = normalizeTerminalContextsForThread(threadId, [
              ...existing.terminalContexts,
              ...contexts,
            ]).slice(existing.terminalContexts.length);
            if (acceptedContexts.length === 0) {
              return state;
            }
            return {
              draftsByThreadKey: {
                ...state.draftsByThreadKey,
                [threadKey]: {
                  ...existing,
                  prompt: ensureInlineTerminalContextPlaceholders(
                    existing.prompt,
                    inlineContexts([...existing.terminalContexts, ...acceptedContexts]).length,
                  ),
                  terminalContexts: [...existing.terminalContexts, ...acceptedContexts],
                },
              },
            };
          });
        },
        removeTerminalContext: (threadRef, contextId) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0 || contextId.length === 0) {
            return;
          }
          set((state) => {
            const current = state.draftsByThreadKey[threadKey];
            if (!current) {
              return state;
            }
            const nextDraft: ComposerThreadDraftState = {
              ...current,
              terminalContexts: current.terminalContexts.filter(
                (context) => context.id !== contextId,
              ),
            };
            const nextDraftsByThreadKey = { ...state.draftsByThreadKey };
            if (shouldRemoveDraft(nextDraft)) {
              delete nextDraftsByThreadKey[threadKey];
            } else {
              nextDraftsByThreadKey[threadKey] = nextDraft;
            }
            return { draftsByThreadKey: nextDraftsByThreadKey };
          });
        },
        clearTerminalContexts: (threadRef) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0) {
            return;
          }
          set((state) => {
            const current = state.draftsByThreadKey[threadKey];
            if (!current || current.terminalContexts.length === 0) {
              return state;
            }
            const nextDraft: ComposerThreadDraftState = {
              ...current,
              terminalContexts: [],
            };
            const nextDraftsByThreadKey = { ...state.draftsByThreadKey };
            if (shouldRemoveDraft(nextDraft)) {
              delete nextDraftsByThreadKey[threadKey];
            } else {
              nextDraftsByThreadKey[threadKey] = nextDraft;
            }
            return { draftsByThreadKey: nextDraftsByThreadKey };
          });
        },
        addReviewComment: (threadRef, comment) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef);
          if (!threadKey || !isReviewCommentContext(comment)) return;
          set((state) => {
            const existing = state.draftsByThreadKey[threadKey] ?? createEmptyThreadDraft();
            const reviewComments = existing.reviewComments.filter(
              (entry) => entry.id !== comment.id,
            );
            return {
              draftsByThreadKey: {
                ...state.draftsByThreadKey,
                [threadKey]: {
                  ...existing,
                  reviewComments: [...reviewComments, { ...comment }],
                },
              },
            };
          });
        },
        setReviewComments: (threadRef, comments) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef);
          if (!threadKey) return;
          const reviewComments = comments
            .filter(isReviewCommentContext)
            .map((comment) => ({ ...comment }));
          set((state) => {
            const existing = state.draftsByThreadKey[threadKey] ?? createEmptyThreadDraft();
            const nextDraft = { ...existing, reviewComments };
            const nextDraftsByThreadKey = { ...state.draftsByThreadKey };
            if (shouldRemoveDraft(nextDraft)) delete nextDraftsByThreadKey[threadKey];
            else nextDraftsByThreadKey[threadKey] = nextDraft;
            return { draftsByThreadKey: nextDraftsByThreadKey };
          });
        },
        removeReviewComment: (threadRef, commentId) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef);
          if (!threadKey || !commentId) return;
          set((state) => {
            const current = state.draftsByThreadKey[threadKey];
            if (!current) return state;
            const reviewComments = current.reviewComments.filter((entry) => entry.id !== commentId);
            if (reviewComments.length === current.reviewComments.length) return state;
            const nextDraft = { ...current, reviewComments };
            const nextDraftsByThreadKey = { ...state.draftsByThreadKey };
            if (shouldRemoveDraft(nextDraft)) delete nextDraftsByThreadKey[threadKey];
            else nextDraftsByThreadKey[threadKey] = nextDraft;
            return { draftsByThreadKey: nextDraftsByThreadKey };
          });
        },
        clearPersistedAttachments: (threadRef) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0) {
            return;
          }
          set((state) => {
            const current = state.draftsByThreadKey[threadKey];
            if (!current) {
              return state;
            }
            const nextDraft: ComposerThreadDraftState = {
              ...current,
              persistedAttachments: [],
              nonPersistedImageIds: [],
            };
            const nextDraftsByThreadKey = { ...state.draftsByThreadKey };
            if (shouldRemoveDraft(nextDraft)) {
              delete nextDraftsByThreadKey[threadKey];
            } else {
              nextDraftsByThreadKey[threadKey] = nextDraft;
            }
            return { draftsByThreadKey: nextDraftsByThreadKey };
          });
        },
        syncPersistedAttachments: (threadRef, attachments) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef);
          if (!threadKey) {
            return;
          }
          const attachmentIdSet = new Set(attachments.map((attachment) => attachment.id));
          set((state) => {
            const current = state.draftsByThreadKey[threadKey];
            if (!current) {
              return state;
            }
            const nextDraft: ComposerThreadDraftState = {
              ...current,
              // Stage attempted attachments so persist middleware can try writing them.
              persistedAttachments: attachments,
              nonPersistedImageIds: current.nonPersistedImageIds.filter(
                (id) => !attachmentIdSet.has(id),
              ),
            };
            const nextDraftsByThreadKey = { ...state.draftsByThreadKey };
            if (shouldRemoveDraft(nextDraft)) {
              delete nextDraftsByThreadKey[threadKey];
            } else {
              nextDraftsByThreadKey[threadKey] = nextDraft;
            }
            return { draftsByThreadKey: nextDraftsByThreadKey };
          });
          void keepOriginals(get().draftsByThreadKey[threadKey]?.images ?? []);
          Promise.resolve().then(() => {
            verifyPersistedAttachments(threadKey, attachments, set);
          });
        },
        clearComposerContent: (threadRef, sending, sent) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0) {
            return;
          }
          set((state) => {
            const current = state.draftsByThreadKey[threadKey];
            if (!current && !sending) {
              return state;
            }
            const nextDraft: ComposerThreadDraftState = {
              ...withoutWordsBack(current ?? EMPTY_THREAD_DRAFT),
              ...(sending
                ? {
                    pendingSends: [
                      ...(current?.pendingSends ?? []),
                      { ...sending, phase: "sending" },
                    ],
                  }
                : {}),
              ...(sent === undefined || current === undefined
                ? EMPTY_CONTENT
                : contentAddedSince(sent, current)),
            };
            const nextDraftsByThreadKey = { ...state.draftsByThreadKey };
            if (shouldRemoveDraft(nextDraft)) {
              delete nextDraftsByThreadKey[threadKey];
            } else {
              nextDraftsByThreadKey[threadKey] = nextDraft;
            }
            return { draftsByThreadKey: nextDraftsByThreadKey };
          });
          if (sending) flushComposerDrafts();
        },
        saveComposerSend: (threadRef, send) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0) return;
          set((state) => {
            const current = state.draftsByThreadKey[threadKey] ?? EMPTY_THREAD_DRAFT;
            const pendingSends = [
              ...(current.pendingSends ?? []),
              { ...send, phase: "failed" as const },
            ];
            return {
              draftsByThreadKey: {
                ...state.draftsByThreadKey,
                [threadKey]: { ...current, pendingSends },
              },
            };
          });
          flushComposerDrafts();
        },
        renameComposerSend: (threadRef, from, to) => {
          set((state) => {
            const key = resolveComposerDraftKey(state, threadRef);
            const current = key ? state.draftsByThreadKey[key] : undefined;
            if (!key || !current?.pendingSends) return state;
            const pendingSends = current.pendingSends.map((send) => {
              if (send.messageId !== from) return send;
              // The key is of the words that went under the old id.
              const { messageKey: _, ...words } = send;
              return { ...words, messageId: to };
            });
            return {
              draftsByThreadKey: {
                ...state.draftsByThreadKey,
                [key]: { ...current, pendingSends },
              },
            };
          });
          flushComposerDrafts();
        },
        keyComposerSend: (threadRef, messageId, messageKey) => {
          set((state) => {
            const key = resolveComposerDraftKey(state, threadRef);
            const current = key ? state.draftsByThreadKey[key] : undefined;
            if (!key || !current?.pendingSends?.some((send) => send.messageId === messageId))
              return state;
            const pendingSends = current.pendingSends.map((send) =>
              send.messageId === messageId ? { ...send, messageKey } : send,
            );
            return {
              draftsByThreadKey: {
                ...state.draftsByThreadKey,
                [key]: { ...current, pendingSends },
              },
            };
          });
          flushComposerDrafts();
        },
        settleComposerSend: (threadRef, messageId, outcome, retryImages) => {
          set((state) => {
            const key = resolveComposerDraftKey(state, threadRef);
            if (!key) return state;
            const current = state.draftsByThreadKey[key];
            const send = current?.pendingSends?.find((entry) => entry.messageId === messageId);
            if (!current || !send) return state;
            const { pendingSends = [], ...editable } = current;
            const remaining =
              outcome === "failed" || outcome === "sending-back"
                ? pendingSends.map((entry) =>
                    entry === send ? { ...send, phase: outcome } : entry,
                  )
                : pendingSends.filter((entry) => entry !== send);
            const draft = {
              ...editable,
              ...(outcome === "restore"
                ? joinComposerContent(
                    retryImages ? { ...send.content, images: retryImages } : send.content,
                    editable,
                  )
                : {}),
              ...(remaining.length ? { pendingSends: remaining } : {}),
            };
            const draftsByThreadKey = { ...state.draftsByThreadKey };
            if (shouldRemoveDraft(draft)) delete draftsByThreadKey[key];
            else draftsByThreadKey[key] = draft;
            return { draftsByThreadKey };
          });
        },
        clearComposerPromptAndImages: (threadRef) => {
          const threadKey = resolveComposerDraftKey(get(), threadRef) ?? "";
          if (threadKey.length === 0) {
            return;
          }
          set((state) => {
            const current = state.draftsByThreadKey[threadKey];
            if (!current) {
              return state;
            }
            for (const image of current.images) {
              revokeObjectPreviewUrl(image.previewUrl);
            }
            const nextDraft: ComposerThreadDraftState = {
              ...current,
              // Files stay, as contexts do: the stash cannot carry them.
              prompt: reconcileInlineFilePlaceholders(
                ensureInlineTerminalContextPlaceholders(
                  "",
                  inlineContexts(current.terminalContexts).length,
                ),
                current.files.length,
              ),
              images: [],
              nonPersistedImageIds: [],
              persistedAttachments: [],
            };
            const nextDraftsByThreadKey = { ...state.draftsByThreadKey };
            if (shouldRemoveDraft(nextDraft)) {
              delete nextDraftsByThreadKey[threadKey];
            } else {
              nextDraftsByThreadKey[threadKey] = nextDraft;
            }
            return { draftsByThreadKey: nextDraftsByThreadKey };
          });
        },
        moveComposerPromptAndImages: (from, to) => {
          const fromKey = resolveComposerDraftKey(get(), from) ?? "";
          const toKey = resolveComposerDraftKey(get(), to) ?? "";
          if (fromKey.length === 0 || toKey.length === 0 || fromKey === toKey) {
            return;
          }
          set((state) => {
            const source = state.draftsByThreadKey[fromKey];
            if (!source) {
              return state;
            }
            const destination = state.draftsByThreadKey[toKey] ?? createEmptyThreadDraft();
            // Inline placeholders reference the source's terminal contexts,
            // which stay behind; re-anchor the moved prompt to whatever
            // contexts the destination already holds. The moved pictures
            // keep their places; the destination's own go first, as their
            // images do.
            const movedPrompt = reconcileInlineFilePlaceholders(
              ensureInlinePicturePlaceholders(
                ensureInlineTerminalContextPlaceholders(
                  stripInlineTerminalContextPlaceholders(source.prompt),
                  inlineContexts(destination.terminalContexts).length,
                ),
                destination.images.length + source.images.length,
              ),
              destination.files.length + source.files.length,
            );
            // Who may take it is the place's it left, and so is the task its put made there.
            const { made: _there, ...task } = source.task ?? {};
            const moved = standingTask({
              ...task,
              choice: { ...source.task?.choice, forMate: null },
            });
            const nextDestination: ComposerThreadDraftState = {
              ...withTask(destination, moved ?? destination.task),
              prompt: movedPrompt,
              images: [...destination.images, ...source.images],
              files: [...destination.files, ...source.files],
              nonPersistedImageIds: [
                ...destination.nonPersistedImageIds,
                ...source.nonPersistedImageIds,
              ],
              persistedAttachments: [
                ...destination.persistedAttachments,
                ...source.persistedAttachments,
              ],
            };
            // Same clearing shape as clearComposerPromptAndImages, but the
            // preview URLs are NOT revoked: the images moved and their blobs
            // are still referenced from the destination.
            const nextSource: ComposerThreadDraftState = {
              ...withTask(source, undefined),
              prompt: ensureInlineTerminalContextPlaceholders(
                "",
                inlineContexts(source.terminalContexts).length,
              ),
              images: [],
              nonPersistedImageIds: [],
              persistedAttachments: [],
              files: [],
            };
            const nextDraftsByThreadKey = { ...state.draftsByThreadKey };
            if (shouldRemoveDraft(nextSource)) {
              delete nextDraftsByThreadKey[fromKey];
            } else {
              nextDraftsByThreadKey[fromKey] = nextSource;
            }
            if (shouldRemoveDraft(nextDestination)) {
              delete nextDraftsByThreadKey[toKey];
            } else {
              nextDraftsByThreadKey[toKey] = nextDestination;
            }
            return { draftsByThreadKey: nextDraftsByThreadKey };
          });
        },
      };
    },
    {
      name: COMPOSER_DRAFT_STORAGE_KEY,
      skipHydration: true,
      version: COMPOSER_DRAFT_STORAGE_VERSION,
      storage: composerPersistStorage,
      // A value stored by another version is read in the current shape; `merge`
      // normalizes it and the entries it does not change keep their bytes.
      migrate: (persistedState) => persistedState as ComposerPersistState,
      // Defer the draft walk and serialization until the storage write flushes.
      partialize: (state): ComposerPersistState => ({ capturedState: state }),
      merge: (persistedState, currentState) => {
        const normalizedPersisted =
          normalizeCurrentPersistedComposerDraftStoreState(persistedState);
        const draftsByThreadKey = Object.fromEntries(
          Object.entries(normalizedPersisted.draftsByThreadKey).map(([threadKey, draft]) => [
            threadKey,
            toHydratedThreadDraft(draft),
          ]),
        );
        const draftThreadsByThreadKey = Object.fromEntries(
          Object.entries(normalizedPersisted.draftThreadsByThreadKey).map(
            ([threadKey, draftThread]) => [threadKey, toHydratedDraftThreadState(draftThread)],
          ),
        ) as Record<string, DraftThreadState>;
        const aimsByThreadKey = { ...normalizedPersisted.aimsByThreadKey };
        // A message that did not go shares its aim with the composer, by which both settle at once.
        for (const [threadKey, { about }] of Object.entries(aimsByThreadKey)) {
          for (const send of draftsByThreadKey[threadKey]?.pendingSends ?? []) {
            if (Equal.equals(send.about, about)) send.about = about;
          }
        }
        const hydratedState = {
          ...currentState,
          draftsByThreadKey,
          aimsByThreadKey,
          draftThreadsByThreadKey,
          logicalProjectDraftThreadKeyByLogicalProjectKey:
            normalizedPersisted.logicalProjectDraftThreadKeyByLogicalProjectKey,
          stickyModelSelectionByProvider: normalizedPersisted.stickyModelSelectionByProvider ?? {},
          stickyActiveProvider: normalizedPersisted.stickyActiveProvider ?? null,
        };
        accountEntryStorage.baseline(COMPOSER_DRAFT_STORAGE_KEY, {
          ...partializeComposerDraftStoreState(hydratedState),
          aimsByThreadKey,
        });
        return hydratedState;
      },
    },
  ),
);

export const useComposerDraftStore = composerDraftStore;

function mergedPlaceIds(source: readonly { id: string }[], merged: readonly { id: string }[]) {
  const ids = source.map(({ id }) => id);
  const added = merged.filter(({ id }) => !ids.includes(id));
  return [...added.map(({ id }) => id), ...ids];
}

function keepLocalDraftEdits(
  threadKey: string,
  mine: ComposerThreadDraftState,
  incoming: ComposerThreadDraftState,
  written: ComposerThreadDraftState,
): ComposerThreadDraftState {
  const entry = accountEntryStorage.knownEntry(
    COMPOSER_DRAFT_STORAGE_KEY,
    "draftsByThreadKey",
    threadKey,
  );
  const base = normalizePersistedDrafts({ [threadKey]: entry })[threadKey];
  const local = persistedComposerContent(withLabelsOfUnstored(mine));
  const pictures = restorePicturePlaces(local.prompt, local.pictureIds, local.attachments);
  const files = restoreFilePlaces(pictures.prompt, local.fileIds, local.files ?? []);
  const edited = files.prompt !== (base?.prompt ?? "");
  const keepsPictures = !Equal.equals(pictures.attachments, base?.attachments ?? []);
  const keepsFiles = !Equal.equals(files.files, base?.files ?? []);
  if (edited || keepsPictures || keepsFiles) {
    const held = base === undefined ? createEmptyThreadDraft() : toHydratedThreadDraft(base);
    const joined = withTheirReturned(mine, held, written);
    if (joined !== mine) return keepLocalDraftEdits(threadKey, joined, incoming, written);
  }
  const merged = { ...incoming };
  if (keepsPictures) {
    merged.images = mine.images;
    merged.nonPersistedImageIds = mine.nonPersistedImageIds;
    merged.persistedAttachments = mine.persistedAttachments;
  }
  const pending = mine.files.filter((file) => file.uploaded === null);
  if (keepsFiles) {
    merged.files = mine.files;
  } else {
    merged.files = [
      ...pending.filter(({ id }) => !incoming.files.some((file) => file.id === id)),
      ...incoming.files,
    ];
  }
  merged.terminalContexts = Equal.equals(local.terminalContexts ?? [], base?.terminalContexts ?? [])
    ? [...incoming.terminalContexts, ...mine.terminalContexts.filter((context) => context.pointed)]
    : mine.terminalContexts;
  if (!Equal.equals(mine.reviewComments, base?.reviewComments ?? [])) {
    merged.reviewComments = mine.reviewComments;
  }
  if (!Equal.equals(mine.modelSelectionByProvider, base?.modelSelectionByProvider ?? {})) {
    merged.modelSelectionByProvider = mine.modelSelectionByProvider;
  }
  if (mine.activeProvider !== (base?.activeProvider ?? null)) {
    merged.activeProvider = mine.activeProvider;
  }
  if (mine.runtimeMode !== (base?.runtimeMode ?? null)) merged.runtimeMode = mine.runtimeMode;
  const task = Equal.equals(mine.task, base?.task) ? incoming.task : mine.task;

  const source =
    edited || (pending.length > 0 && incoming.prompt === files.prompt) ? mine : incoming;
  const count = inlineContexts(merged.terminalContexts).length;
  const prompt =
    count === inlineContexts(source.terminalContexts).length
      ? source.prompt
      : ensureInlineTerminalContextPlaceholders(
          stripInlineTerminalContextPlaceholders(source.prompt),
          count,
        );
  const pictureIds = mergedPlaceIds(source.images, merged.images);
  const placedPictures = restorePicturePlaces(
    reconcileInlinePicturePlaceholders(prompt, pictureIds.length),
    pictureIds,
    merged.images,
  );
  const fileIds = mergedPlaceIds(source.files, merged.files);
  const placedFiles = restoreFilePlaces(
    reconcileInlineFilePlaceholders(placedPictures.prompt, fileIds.length),
    fileIds,
    merged.files,
  );
  merged.images = placedPictures.attachments;
  merged.files = placedFiles.files;
  merged.prompt = placedFiles.prompt;
  // They name the words of the prompt that stands.
  return {
    ...withoutWordsBack(withTask(merged, task)),
    ...(source.wordsBack === undefined ? {} : { wordsBack: source.wordsBack }),
  };
}

/**
 * This tab's unsaved draft (`mine`, over `held`) with the messages whose words another tab had
 * returned to it meanwhile (`written`): they join it whole, with what they carried, as they do in
 * a box that holds words. `mine` itself where nothing came back.
 */
function withTheirReturned(
  mine: ComposerThreadDraftState,
  held: ComposerThreadDraftState,
  written: ComposerThreadDraftState,
): ComposerThreadDraftState {
  const known = new Set([...(mine.wordsBack ?? []), ...(held.wordsBack ?? [])]);
  const returned = (written.wordsBack ?? []).filter((id) => !known.has(id));
  if (returned.length === 0) return mine;
  // Returned words go after what the draft held; where that changed too, the whole of it joins.
  const before = written.prompt.startsWith(held.prompt.trimEnd()) ? held.prompt.trimEnd() : "";
  const after = stripInlineTerminalContextPlaceholders(written.prompt.slice(before.length));
  const places = (marker: string) => before.split(marker).length - 1;
  const not = (own: readonly { id: string }[]) => (one: { id: string }) =>
    !own.some(({ id }) => id === one.id);
  const images = written.images.slice(places(INLINE_PICTURE_PLACEHOLDER));
  const pictures = restorePicturePlaces(
    after,
    images.map(({ id }) => id),
    images.filter(not(mine.images)),
  );
  const attached = written.files.slice(places(INLINE_FILE_PLACEHOLDER));
  const files = restoreFilePlaces(
    pictures.prompt,
    attached.map(({ id }) => id),
    attached.filter(not(mine.files)),
  );
  return {
    ...mine,
    prompt: [mine.prompt.trimEnd(), files.prompt.trim()].filter((part) => part !== "").join("\n\n"),
    images: [...mine.images, ...pictures.attachments],
    persistedAttachments: [
      ...mine.persistedAttachments,
      ...written.persistedAttachments.filter(({ id }) =>
        pictures.attachments.some((image) => image.id === id),
      ),
    ],
    files: [...mine.files, ...files.files],
    wordsBack: [...(mine.wordsBack ?? []), ...returned],
  };
}

/** Another tab's draft with what came back and only this tab has yet in place of its labels. */
function withReturnedInPlace(
  mine: Omit<ComposerThreadDraftState, "pendingSends">,
  theirs: Omit<ComposerThreadDraftState, "pendingSends">,
): Omit<ComposerThreadDraftState, "pendingSends"> {
  let { prompt } = theirs;
  const images = [...theirs.images];
  const files = [...theirs.files];
  for (const image of mine.images) {
    if (!image.standsFor || images.some(({ id }) => id === image.id)) continue;
    const place = placeOfLabel(prompt, image.standsFor, INLINE_PICTURE_PLACEHOLDER);
    if (place === null) continue;
    prompt = place.prompt;
    images.splice(place.index, 0, image);
  }
  for (const attached of mine.files) {
    if (!attached.standsFor || files.some(({ id }) => id === attached.id)) continue;
    const place = placeOfLabel(prompt, attached.standsFor, INLINE_FILE_PLACEHOLDER);
    if (place === null) continue;
    prompt = place.prompt;
    files.splice(place.index, 0, attached);
  }
  return { ...theirs, prompt, images, files };
}

/** Another tab aimed a conversation, sent its message or cleared it: so does this one. */
function followAimOfOtherTab(event: StorageEvent): void {
  const field = "aimsByThreadKey";
  const prefix = accountStorageKey(`${COMPOSER_DRAFT_STORAGE_KEY}:${field}:`);
  if (prefix === null || !event.key?.startsWith(prefix)) return;
  const threadKey = event.key.slice(prefix.length);
  const entry = accountEntryStorage.readEntry(COMPOSER_DRAFT_STORAGE_KEY, field, threadKey);
  const theirs = storedAim(entry);
  // Written by a build whose aim this one cannot read: not cleared, only unknown here.
  if (entry !== null && theirs === undefined) return;
  const state = useComposerDraftStore.getState();
  const known = storedAim(
    accountEntryStorage.knownEntry(COMPOSER_DRAFT_STORAGE_KEY, field, threadKey),
  );
  const { [threadKey]: mine, ...others } = state.aimsByThreadKey;
  accountEntryStorage.follow(COMPOSER_DRAFT_STORAGE_KEY, field, threadKey, theirs);
  // Aimed or cleared here since: this tab's stands, and is written next.
  if (!Equal.equals(mine, known) || Equal.equals(mine, theirs)) return;
  useComposerDraftStore.setState({
    aimsByThreadKey: theirs === undefined ? others : { ...others, [threadKey]: theirs },
  });
}

function followDraftOfOtherTab(event: StorageEvent): void {
  const prefix = accountStorageKey(`${COMPOSER_DRAFT_STORAGE_KEY}:draftsByThreadKey:`);
  if (prefix === null || !event.key?.startsWith(prefix)) return;
  const threadKey = event.key.slice(prefix.length);
  const entry = accountEntryStorage.readEntry(
    COMPOSER_DRAFT_STORAGE_KEY,
    "draftsByThreadKey",
    threadKey,
  );
  const stored = normalizePersistedDrafts({ [threadKey]: entry })[threadKey];
  // Written by a build whose draft this one cannot read: not cleared, only unknown here.
  if (entry !== null && stored === undefined) return;
  const state = useComposerDraftStore.getState();
  const current = state.draftsByThreadKey[threadKey];
  const { pendingSends: storedSends = [], ...written } =
    stored === undefined ? createEmptyThreadDraft() : toHydratedThreadDraft(stored);
  const { pendingSends: heldSends = [], ...mine } = current ?? createEmptyThreadDraft();
  const theirs = withReturnedInPlace(mine, written);
  const own = heldSends.filter(({ phase }) => phase !== "elsewhere");
  const saved = storedSends.map(
    (send) =>
      own.find(({ messageId }) => messageId === send.messageId) ?? {
        ...send,
        phase: "elsewhere" as const,
      },
  );
  const unsaved = own.filter((send) => !saved.includes(send));
  // Pictures in no storage yet: the other tab never had them, so they stay at the head of its text.
  const unstored = mine.images.filter(
    ({ id }) => ![...mine.persistedAttachments, ...theirs.images].some((image) => image.id === id),
  );
  // Storage keeps neither a picture's original nor its file object, by which its upload is known:
  // one the other tab left as it was stays this tab's own.
  const asStored = (draft: typeof theirs, id: string) =>
    draft.persistedAttachments.find((attachment) => attachment.id === id);
  const followed = theirs.images.map((image) =>
    Equal.equals(asStored(mine, image.id), asStored(theirs, image.id))
      ? (mine.images.find(({ id }) => id === image.id) ?? image)
      : image,
  );
  const content: ComposerThreadDraftState = {
    ...theirs,
    prompt: INLINE_PICTURE_PLACEHOLDER.repeat(unstored.length) + theirs.prompt,
    images: [...unstored, ...followed],
    nonPersistedImageIds: [...unstored, ...theirs.images]
      .map(({ id }) => id)
      .filter((id) => !written.images.some((image) => image.id === id)),
    // Storage keeps no attached output's text: this tab's own copy of it stays.
    terminalContexts: theirs.terminalContexts.map(
      (context) => mine.terminalContexts.find(({ id }) => id === context.id) ?? context,
    ),
  };
  const withSends = (body: ComposerThreadDraftState, pendingSends: typeof saved) => {
    const draft = { ...body, ...(pendingSends.length > 0 ? { pendingSends } : {}) };
    const draftsByThreadKey = { ...state.draftsByThreadKey };
    if (shouldRemoveDraft(draft)) delete draftsByThreadKey[threadKey];
    else draftsByThreadKey[threadKey] = draft;
    return draftsByThreadKey;
  };
  const merged = keepLocalDraftEdits(threadKey, mine, content, written);
  const known = withSends(content, [
    ...saved,
    ...unsaved.filter(({ phase }) => phase === "recovering"),
  ]);
  accountEntryStorage.follow(
    COMPOSER_DRAFT_STORAGE_KEY,
    "draftsByThreadKey",
    threadKey,
    partializeComposerDraftStoreState({ ...state, draftsByThreadKey: known }).draftsByThreadKey[
      threadKey
    ],
  );
  const pendingSends = [...saved, ...unsaved];
  useComposerDraftStore.setState({ draftsByThreadKey: withSends(merged, pendingSends) });
  void bringOriginalsBack([threadKey]);
}

/** Every image a draft holds: in its box and in its messages on the way. */
const imagesOf = (draft: ComposerThreadDraftState | undefined): ComposerImageAttachment[] => [
  ...(draft?.images ?? []),
  ...(draft?.pendingSends ?? []).flatMap(({ content }) => content.images),
];

/**
 * Drafts read from storage hold a cropped picture's copy alone: its pasted file, kept beside them
 * (`composerOriginals.ts`), joins it here, so it can be cropped anew and go along where it was to.
 */
async function bringOriginalsBack(threadKeys: ReadonlyArray<string>): Promise<void> {
  const sameAccount = captureAccountLifetime();
  const { draftsByThreadKey } = useComposerDraftStore.getState();
  const missing = new Set(
    threadKeys
      .flatMap((threadKey) => imagesOf(draftsByThreadKey[threadKey]))
      .filter(({ picture }) => picture?.source === null)
      .map(({ id }) => id),
  );
  await Promise.all(
    [...missing].map(async (id) => {
      const source = await readOriginal(id);
      if (source === null || !sameAccount()) return;
      useComposerDraftStore.setState((state) => {
        const back = (content: ComposerContent) => ({
          images: content.images.map((image) => {
            if (image.id !== id || image.picture?.source !== null) return image;
            const saved = content.persistedAttachments.find((entry) => entry.id === id);
            const keepOriginal = saved?.picture?.keepOriginal === true;
            return { ...image, picture: { ...image.picture, source, keepOriginal } };
          }),
        });
        const held = Object.entries(state.draftsByThreadKey).filter(([, draft]) =>
          imagesOf(draft).some((image) => image.id === id && image.picture?.source === null),
        );
        if (held.length === 0) return state;
        return {
          draftsByThreadKey: {
            ...state.draftsByThreadKey,
            ...Object.fromEntries(
              held.map(([threadKey, draft]) => [
                threadKey,
                {
                  ...draft,
                  ...back(draft),
                  ...(draft.pendingSends === undefined
                    ? {}
                    : {
                        pendingSends: draft.pendingSends.map((send) => ({
                          ...send,
                          content: { ...send.content, ...back(send.content) },
                        })),
                      }),
                },
              ]),
            ),
          },
        };
      });
    }),
  );
}

let changingAccount = false;
onAccountLifetimeClose(() => {
  window.removeEventListener("storage", followDraftOfOtherTab);
  window.removeEventListener("storage", followAimOfOtherTab);
  composerDebouncedStorage.flush();
  changingAccount = true;
  useComposerDraftStore.setState(useComposerDraftStore.getInitialState(), true);
  changingAccount = false;
});
onAccountLifetimeOpen(() => {
  void useComposerDraftStore.persist.rehydrate();
  window.addEventListener("storage", followDraftOfOtherTab);
  window.addEventListener("storage", followAimOfOtherTab);
  const drafts = Object.entries(useComposerDraftStore.getState().draftsByThreadKey);
  void bringOriginalsBack(drafts.map(([threadKey]) => threadKey));
  void sweepOriginals(new Set(drafts.flatMap(([, draft]) => imagesOf(draft)).map(({ id }) => id)));
});

/**
 * Pictures taken out of a composer that could not go where they were going: back at the head of
 * its text, as many as it has room for. Returns those that came back.
 */
export function returnImagesToDraft(
  target: ComposerThreadTarget,
  images: ReadonlyArray<ComposerImageAttachment>,
): ComposerImageAttachment[] {
  const drafts = useComposerDraftStore.getState();
  const held = drafts.getComposerDraft(target);
  let room =
    PROVIDER_SEND_TURN_MAX_ATTACHMENTS -
    composerAttachmentCount(held?.images ?? [], held?.files ?? []);
  const returned = images.filter((image) => {
    room -= composerAttachmentCount([image], []);
    return room >= 0;
  });
  for (const image of returned.toReversed()) {
    const prompt = drafts.getComposerDraft(target)?.prompt ?? "";
    const previewUrl = image.previewUrl.startsWith("blob:")
      ? URL.createObjectURL(image.file)
      : image.previewUrl;
    drafts.insertImage(
      target,
      `${INLINE_PICTURE_PLACEHOLDER}${prompt}`,
      { ...image, previewUrl },
      0,
    );
  }
  return returned;
}

export function beginBackgroundDraftSubmissionByRef(threadRef: ScopedThreadRef): void {
  const threadKey = scopedThreadKey(threadRef);
  useComposerDraftStore.setState((state) => {
    if (state.backgroundSubmissionThreadKeys[threadKey]) {
      return state;
    }
    return {
      backgroundSubmissionThreadKeys: {
        ...state.backgroundSubmissionThreadKeys,
        [threadKey]: true,
      },
    };
  });
}

export function clearBackgroundDraftSubmissionByRef(threadRef: ScopedThreadRef): void {
  const threadKey = scopedThreadKey(threadRef);
  useComposerDraftStore.setState((state) => {
    if (!state.backgroundSubmissionThreadKeys[threadKey]) {
      return state;
    }
    const backgroundSubmissionThreadKeys = { ...state.backgroundSubmissionThreadKeys };
    delete backgroundSubmissionThreadKeys[threadKey];
    return { backgroundSubmissionThreadKeys };
  });
}

export function useBackgroundDraftSubmissionPending(threadRef: ScopedThreadRef | null): boolean {
  const threadKey = threadRef ? scopedThreadKey(threadRef) : null;
  return useComposerDraftStore(
    (state) => threadKey !== null && state.backgroundSubmissionThreadKeys[threadKey] === true,
  );
}

export function useComposerThreadDraft(threadRef: ComposerThreadTarget): ComposerThreadDraftState {
  return useComposerDraftStore((state) => {
    return getComposerDraftState(state, threadRef) ?? EMPTY_THREAD_DRAFT;
  });
}

/**
 * Whether a conversation's next message is about this Draft: its composer is aimed at it, and, once
 * sent, takes the Draft's Accept back where its press asked for that.
 */
export function useComposerAimedAt(
  threadRef: ComposerThreadTarget | null,
  draft: { readonly appId: string; readonly number: number },
): "asks" | "takes-back" | undefined {
  return useComposerDraftStore((state) => {
    const about = threadRef === null ? undefined : state.getComposerAim(threadRef);
    if (threadRef === null || about?.appId !== draft.appId || about.number !== draft.number)
      return undefined;
    return state.getComposerAimBack(threadRef) === undefined ? "asks" : "takes-back";
  });
}

/**
 * A draft beside its words: what stands around a composer's text. A key typed changes the words
 * and none of this, so whoever reads it is not drawn again for the key.
 */
export function useComposerThreadDraftBesideWords(threadRef: ComposerThreadTarget): Omit<
  ComposerThreadDraftState,
  "prompt"
> & {
  /** The Draft the composer is aimed at (`aimsByThreadKey`). */
  readonly aim?: ComposerAimAbout;
} {
  return useComposerDraftStore(
    useShallow((state) => {
      const draft = getComposerDraftState(state, threadRef);
      const aim = state.aimsByThreadKey[composerAimKey(threadRef)]?.about;
      const aimed = aim === undefined ? {} : { aim };
      if (!draft)
        return aim === undefined ? EMPTY_DRAFT_BESIDE_WORDS : { ...EMPTY_DRAFT_BESIDE_WORDS, aim };
      // The first key makes the draft, with lists of its own that hold nothing: the same nothing
      // as before it, so that key draws its reader once (for the words there now are), not again
      // for each list.
      return {
        images: draft.images.length === 0 ? EMPTY_IMAGES : draft.images,
        nonPersistedImageIds:
          draft.nonPersistedImageIds.length === 0 ? EMPTY_IDS : draft.nonPersistedImageIds,
        persistedAttachments:
          draft.persistedAttachments.length === 0
            ? EMPTY_PERSISTED_ATTACHMENTS
            : draft.persistedAttachments,
        files: draft.files.length === 0 ? EMPTY_FILES : draft.files,
        terminalContexts:
          draft.terminalContexts.length === 0 ? EMPTY_TERMINAL_CONTEXTS : draft.terminalContexts,
        reviewComments:
          draft.reviewComments.length === 0 ? EMPTY_REVIEW_COMMENTS : draft.reviewComments,
        modelSelectionByProvider: modelSelectionsOrNone(draft.modelSelectionByProvider),
        activeProvider: draft.activeProvider,
        runtimeMode: draft.runtimeMode,
        ...(draft.task === undefined ? {} : { task: draft.task }),
        ...aimed,
      };
    }),
  );
}

/** A draft's words: none where nothing is drafted. */
export function composerDraftWords(
  state: Pick<ComposerDraftStoreState, "draftsByThreadKey" | "draftThreadsByThreadKey">,
  threadRef: ComposerThreadTarget,
): string {
  return getComposerDraftState(state, threadRef)?.prompt ?? "";
}

/** A draft's words as they are now, for a moment that acts on them and shows none. */
export function readComposerDraftWords(threadRef: ComposerThreadTarget): string {
  return composerDraftWords(useComposerDraftStore.getState(), threadRef);
}

/**
 * Tells `onChange` when a composer's words change while `active`: by a key, by anything else that
 * writes them, or by the composer turning to a conversation whose words differ. For what answers
 * such a change and shows no words (a refusal to take back, a menu to shut): watched here, only
 * while that is on screen, its owner is not drawn again for every key.
 */
export function useComposerDraftWordsChange(
  threadRef: ComposerThreadTarget,
  active: boolean,
  onChange: (words: string) => void,
): void {
  const seen = useRef<string | null>(null);
  const changed = useEffectEvent(onChange);
  useEffect(() => {
    if (!active) {
      seen.current = null;
      return;
    }
    const see = (words: string) => {
      const before = seen.current;
      seen.current = words;
      if (before !== null && before !== words) changed(words);
    };
    see(readComposerDraftWords(threadRef));
    return watchComposerDraftWords(threadRef, see);
  }, [active, threadRef]);
}

/** Tells `onWords` each time a draft's words change, whoever writes them. */
export function watchComposerDraftWords(
  threadRef: ComposerThreadTarget,
  onWords: (words: string) => void,
): () => void {
  let last = readComposerDraftWords(threadRef);
  return useComposerDraftStore.subscribe((state) => {
    const words = composerDraftWords(state, threadRef);
    if (words === last) return;
    last = words;
    onWords(words);
  });
}

function useComposerDraftModelState(threadRef: ComposerThreadTarget): ComposerDraftModelState {
  return useComposerDraftStore(
    useShallow((state) => {
      const draft = getComposerDraftState(state, threadRef);
      return draft
        ? {
            activeProvider: draft.activeProvider,
            modelSelectionByProvider: modelSelectionsOrNone(draft.modelSelectionByProvider),
          }
        : EMPTY_COMPOSER_DRAFT_MODEL_STATE;
    }),
  );
}

export function useEffectiveComposerModelState(input: {
  threadRef?: ComposerThreadTarget;
  draftId?: DraftId;
  providers: ReadonlyArray<ServerProvider>;
  selectedProvider: ProviderDriverKind;
  /**
   * When supplied, the draft's saved selection for this instance takes
   * precedence over the driver-kind bucket — so a custom `codex_personal`
   * instance reads its own model, not the default Codex's.
   */
  selectedInstanceId?: ProviderInstanceId | null | undefined;
  threadStarted: boolean;
  threadModelSelection: ModelSelection | null | undefined;
  projectModelSelection: ModelSelection | null | undefined;
  settings: UnifiedSettings;
}): EffectiveComposerModelState {
  const draft = useComposerDraftModelState(input.threadRef ?? input.draftId ?? DraftId.make(""));

  return useMemo(
    () =>
      deriveEffectiveComposerModelState({
        draft,
        providers: input.providers,
        selectedProvider: input.selectedProvider,
        selectedInstanceId: input.selectedInstanceId,
        threadStarted: input.threadStarted,
        threadModelSelection: input.threadModelSelection,
        projectModelSelection: input.projectModelSelection,
        settings: input.settings,
      }),
    [
      draft,
      input.threadStarted,
      input.providers,
      input.settings,
      input.projectModelSelection,
      input.selectedInstanceId,
      input.selectedProvider,
      input.threadModelSelection,
    ],
  );
}

export function markPromotedDraftThreadByRef(threadRef: ScopedThreadRef): void {
  const draftStore = useComposerDraftStore.getState();
  for (const [draftId, draftThread] of Object.entries(draftStore.draftThreadsByThreadKey)) {
    if (
      draftThread.environmentId === threadRef.environmentId &&
      draftThread.threadId === threadRef.threadId
    ) {
      draftStore.markDraftThreadPromoting(DraftId.make(draftId), threadRef);
    }
  }
}

export function finalizePromotedDraftThreadByRef(threadRef: ScopedThreadRef): void {
  const draftStore = useComposerDraftStore.getState();
  for (const [draftId, draftThread] of Object.entries(draftStore.draftThreadsByThreadKey)) {
    const promotedRef = draftThread.promotedTo;
    const matches = promotedRef
      ? promotedRef.environmentId === threadRef.environmentId &&
        promotedRef.threadId === threadRef.threadId
      : draftThread.environmentId === threadRef.environmentId &&
        draftThread.threadId === threadRef.threadId;
    if (matches) {
      const target = DraftId.make(draftId);
      draftStore.markDraftThreadPromoting(target, threadRef);
      draftStore.finalizePromotedDraftThread(target);
    }
  }
  clearBackgroundDraftSubmissionByRef(threadRef);
}
