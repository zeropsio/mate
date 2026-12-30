import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  PROVIDER_SEND_TURN_MAX_ATTACHMENTS,
  PROVIDER_SEND_TURN_MAX_IMAGE_BYTES,
  type EnvironmentId,
  type ThreadId,
  type UserInputAttachments,
  type ChatImageAttachment,
  type ChatFileAttachment,
} from "@t3tools/contracts";
import { useStableHandlers } from "../../hooks/useStableHandlers";
import { randomUUID } from "../../lib/utils";
import { composerAttachmentRoute, type ComposerFileAttachment } from "../../lib/composerFiles";
import { prepareImageForAttachment } from "../../lib/imageCompression";
import {
  releaseAttachmentUploads,
  retryAttachmentUpload,
  retryFileUpload,
  startAttachmentUpload,
  startFileUpload,
  useAttachmentUploadStore,
} from "../../lib/attachmentUploadQueue";
import { readQuestionDraft, writeQuestionDraft } from "../../zerops/draftStorage";
import { keptFilesFor, type KeptQuestionFile } from "./questionDraft.logic";

interface QuestionFile {
  readonly questionId: string;
  /** `image`: a picture the agent looks at. Its bytes are gone after a reload, as a file's are. */
  readonly attachment: Omit<ComposerFileAttachment, "type"> & { readonly type: "image" | "file" };
}

const NO_FILES: ReadonlyArray<QuestionFile> = [];

function upload(environmentId: EnvironmentId, attachment: QuestionFile["attachment"]): void {
  const { file } = attachment;
  if (attachment.type === "image" && file !== null)
    startAttachmentUpload({ environmentId, image: { ...attachment, file } });
  else startFileUpload({ environmentId, file: { ...attachment, type: "file" } });
}

/**
 * An answer's files belong to its question, never the next chat draft. Once uploaded, they are kept
 * in this browser under the signed-in account, so a reload brings them back, and they stay with the
 * question when the Mate asks it again after a restart (`askedKey`).
 */
export function useQuestionAttachments({
  environmentId,
  threadId,
  asked,
  questionId,
  onError,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  /** The open question (`askedKey`), `null` while none is open. */
  readonly asked: string | null;
} & (
  | { readonly questionId: null; readonly onError?: never }
  | { readonly questionId: string | null; readonly onError: (message: string) => void }
)) {
  const scope = asked === null ? null : `${environmentId}:${threadId}:${asked}`;
  const [byScope, setByScope] = useState<Record<string, ReadonlyArray<QuestionFile>>>({});
  const [preparing, setPreparing] = useState<Record<string, number>>({});
  const uploads = useAttachmentUploadStore((state) => state.uploadsByImageId);
  const owned = useRef(new Map<string, QuestionFile["attachment"]>());
  const mounted = useRef(true);
  const reserved = useRef(new Map<string, number>());
  /** How many times a question's files were cleared: a picture still being read then is dropped. */
  const clears = useRef(new Map<string, number>());
  const saved = useRef(new Set<string>());
  useEffect(() => {
    mounted.current = true;
    const files = owned.current;
    return () => {
      mounted.current = false;
      // What is uploaded is kept with the question; the rest goes with the page.
      const { uploadsByImageId } = useAttachmentUploadStore.getState();
      releaseAttachmentUploads(
        [...files.values()].filter(({ id }) => uploadsByImageId[id]?.status !== "ready"),
      );
      files.clear();
    };
  }, []);
  const shown = scope === null ? undefined : byScope[scope];
  const entries = shown ?? NO_FILES;
  const touched = shown !== undefined;

  useEffect(() => {
    if (scope === null || asked === null || touched) return;
    const kept = keptFilesFor(readQuestionDraft("files", environmentId, threadId), asked);
    if (kept.length === 0) return;
    const files = kept.map(({ questionId: of, ...file }): QuestionFile => {
      const attachment = { ...file, file: null };
      owned.current.set(file.id, attachment);
      upload(environmentId, attachment);
      return { questionId: of, attachment };
    });
    reserved.current.set(scope, files.length);
    setByScope((state) => (state[scope] === undefined ? { ...state, [scope]: files } : state));
  }, [asked, environmentId, scope, threadId, touched]);

  useEffect(() => {
    if (asked === null) return;
    const added = entries.flatMap(({ questionId: of, attachment }): KeptQuestionFile[] => {
      const { file: _bytes, uploaded, ...file } = attachment;
      const state = uploads[file.id];
      if (uploaded !== null || saved.current.has(file.id) || state?.status !== "ready") return [];
      return [
        {
          ...file,
          questionId: of,
          uploaded: {
            environmentId: state.environmentId,
            attachmentId: state.attachmentId,
            uploadedAt: Date.now(),
          },
        },
      ];
    });
    if (added.length === 0) return;
    const files = [...keptFilesFor(readQuestionDraft("files", environmentId, threadId), asked)];
    const order = new Map(entries.map(({ attachment }, index) => [attachment.id, index]));
    for (const file of added) {
      const position = order.get(file.id)!;
      const next = files.findIndex(({ id }) => (order.get(id) ?? -1) > position);
      files.splice(next < 0 ? files.length : next, 0, file);
    }
    if (writeQuestionDraft("files", environmentId, threadId, { asked, files })) {
      for (const file of added) saved.current.add(file.id);
    }
  }, [asked, entries, environmentId, threadId, uploads]);
  const pending = scope === null ? 0 : (preparing[scope] ?? 0);
  const blocked =
    pending > 0 || entries.some((entry) => uploads[entry.attachment.id]?.status !== "ready");
  const current = useMemo(
    () => entries.filter((entry) => entry.questionId === questionId),
    [entries, questionId],
  );

  const add = async (files: ReadonlyArray<File>) => {
    if (scope === null || questionId === null || !onError) return;
    const count = reserved.current.get(scope) ?? 0;
    if (count + files.length > PROVIDER_SEND_TURN_MAX_ATTACHMENTS)
      return onError(
        `Attach up to ${PROVIDER_SEND_TURN_MAX_ATTACHMENTS} files to a question response.`,
      );
    reserved.current.set(scope, count + files.length);
    const clearsBefore = clears.current.get(scope);
    let accepted = 0;
    setPreparing((state) => ({ ...state, [scope]: (state[scope] ?? 0) + files.length }));
    try {
      for (const source of files) {
        const route = composerAttachmentRoute(source);
        if (route.kind === "refused") {
          onError(route.message);
          continue;
        }
        const id = randomUUID();
        let attachment: QuestionFile["attachment"];
        if (route.kind === "picture") {
          const prepared = await prepareImageForAttachment(
            source,
            PROVIDER_SEND_TURN_MAX_IMAGE_BYTES,
          );
          if (!mounted.current || clears.current.get(scope) !== clearsBefore) return;
          if (!prepared.ok) {
            onError(`Could not attach ${source.name}: ${prepared.reason}.`);
            continue;
          }
          const file = prepared.file;
          attachment = {
            type: "image",
            id,
            file,
            name: file.name,
            mimeType: file.type,
            sizeBytes: file.size,
            uploaded: null,
          };
        } else {
          attachment = {
            type: "file",
            id,
            file: source,
            name: source.name,
            mimeType: source.type,
            sizeBytes: source.size,
            uploaded: null,
          };
        }
        upload(environmentId, attachment);
        accepted += 1;
        owned.current.set(id, attachment);
        const row = { questionId, attachment };
        setByScope((state) => ({ ...state, [scope]: [...(state[scope] ?? []), row] }));
      }
    } finally {
      reserved.current.set(
        scope,
        Math.max(0, (reserved.current.get(scope) ?? 0) - (files.length - accepted)),
      );
      if (mounted.current)
        setPreparing((state) => ({ ...state, [scope]: (state[scope] ?? 0) - files.length }));
    }
  };
  const removeFiles = useCallback(
    (ids: ReadonlySet<string>) => {
      if (scope === null || asked === null || ids.size === 0) return;
      const kept = keptFilesFor(readQuestionDraft("files", environmentId, threadId), asked);
      const files = kept.filter((file) => !ids.has(file.id));
      if (files.length !== kept.length) {
        writeQuestionDraft(
          "files",
          environmentId,
          threadId,
          files.length > 0 ? { asked, files } : null,
        );
      }
      const removed = [...ids].flatMap((id) => owned.current.get(id) ?? []);
      if (removed.length === 0) return;
      releaseAttachmentUploads(removed);
      for (const id of ids) owned.current.delete(id);
      reserved.current.set(scope, Math.max(0, (reserved.current.get(scope) ?? 0) - removed.length));
      setByScope((state) => ({
        ...state,
        [scope]: (state[scope] ?? []).filter((entry) => !ids.has(entry.attachment.id)),
      }));
    },
    [asked, environmentId, scope, threadId],
  );
  const remove = (id: string) => {
    removeFiles(new Set([id]));
  };
  const retry = (id: string) => {
    const attachment = owned.current.get(id);
    if (!attachment) return;
    const { file } = attachment;
    if (attachment.type === "image" && file !== null)
      retryAttachmentUpload({ environmentId, image: { ...attachment, file } });
    else retryFileUpload({ environmentId, file: { ...attachment, type: "file" } });
  };
  const forResponse = (): UserInputAttachments | null => {
    if (blocked) return null;
    const result: Record<string, ReadonlyArray<ChatImageAttachment | ChatFileAttachment>> = {};
    for (const { questionId, attachment } of entries) {
      const state = uploads[attachment.id];
      if (state?.status !== "ready" || state.environmentId !== environmentId) return null;
      const { type, name, mimeType, sizeBytes } = attachment;
      result[questionId] = [
        ...(result[questionId] ?? []),
        {
          type,
          id: state.attachmentId,
          name,
          mimeType: mimeType || "application/octet-stream",
          sizeBytes,
        },
      ];
    }
    return result;
  };
  // This question's own files, as this render reads them: called once its answer is taken — after
  // a wait in which the person may have opened another conversation's question — it clears the
  // question that was answered, never the one open by then.
  const clear = useCallback(() => {
    if (scope === null || asked === null) return;
    clears.current.set(scope, (clears.current.get(scope) ?? 0) + 1);
    removeFiles(new Set(entries.map(({ attachment }) => attachment.id)));
  }, [asked, entries, removeFiles, scope]);
  // Called from the press itself, these act on the question open at that press.
  const act = useStableHandlers({ add, remove, retry, forResponse });
  // The same object while what it says stands: the composer it is handed to is drawn again for a
  // file added or uploaded, not for every render of the conversation around it.
  return useMemo(
    () => ({ current, entries, pending, blocked, uploads, ...act, clear }),
    [current, entries, pending, blocked, uploads, act, clear],
  );
}
