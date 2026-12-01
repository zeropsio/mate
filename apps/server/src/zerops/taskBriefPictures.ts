/**
 * What an automated Mate's agent is given of a task brief's pictures (`zeropsio/mate-hq:spec/
 * protocol.md`, "Task pictures"), from what the Mate door answered for each picture the brief
 * names (`briefPictures`), in order: one read is a picture of the turn, within what a turn takes
 * (`PROVIDER_SEND_TURN_MAX_ATTACHMENTS` of them, each a picture type a provider reads); one HQ no
 * longer has is said gone where it stood; one past those limits is said unread. One HQ did not
 * answer for keeps the task from being taken now: it is never worked without its pictures.
 *
 * @module taskBriefPictures
 */
import {
  isProviderSendTurnSupportedImageMimeType,
  PROVIDER_SEND_TURN_MAX_ATTACHMENTS,
  type UploadChatImageAttachment,
} from "@t3tools/contracts";
import {
  briefForAgent,
  type BriefPictureRead,
  type TaskPictureFetch,
} from "@t3tools/shared/taskPictures";

export type TaskBriefPictures =
  | { readonly kind: "not-now" }
  | {
      readonly kind: "brief";
      /** The brief as the agent reads it, each picture where it stood. */
      readonly body: string;
      /** The pictures it is given, in the brief's order: picture n is the n-th. */
      readonly pictures: ReadonlyArray<UploadChatImageAttachment>;
    };

const EXTENSIONS: Readonly<Record<string, string>> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

/** Task brief `body` with its pictures as the Mate door answered each (`fetched`, in its order). */
export function taskBriefPictures(
  body: string,
  fetched: ReadonlyArray<TaskPictureFetch>,
): TaskBriefPictures {
  if (fetched.some((each) => each.kind === "unreachable")) return { kind: "not-now" };
  const pictures: UploadChatImageAttachment[] = [];
  const reads = fetched.map((each): BriefPictureRead => {
    if (each.kind === "gone") return "gone";
    if (
      each.kind !== "read" ||
      !isProviderSendTurnSupportedImageMimeType(each.mimeType) ||
      pictures.length >= PROVIDER_SEND_TURN_MAX_ATTACHMENTS
    )
      return "unread";
    const n = pictures.length + 1;
    pictures.push({
      type: "image",
      name: `picture-${String(n)}.${EXTENSIONS[each.mimeType] ?? "png"}`,
      mimeType: each.mimeType,
      sizeBytes: each.bytes.byteLength,
      dataUrl: `data:${each.mimeType};base64,${Buffer.from(each.bytes).toString("base64")}`,
    });
    return "given";
  });
  return { kind: "brief", body: briefForAgent(body, (index) => reads[index]!), pictures };
}
