/**
 * Pictures in a task's brief (`zeropsio/mate-hq:spec/protocol.md`, "Task pictures"): a brief stays
 * text and shows a picture where it holds a markdown image whose target is a task picture's path,
 *
 *     ![Picture 1](/api/apps/<appId>/tasks/attachments/<id>)
 *
 * recognised by the spec's pattern and no other. HQ keeps no list of a task's pictures: the brief
 * names them. This is the one reader of a brief's pictures, for every side: the words a person
 * reads (the pictures drawn as pictures, never their markdown), what the agent reads (each picture
 * where it stood as the composer's label, `[Picture n]`, so its words point at the picture it is
 * given), and the brief a put sends (each label of the composer's text written as its picture's
 * markdown).
 *
 * @module taskPictures
 */
import { pictureLabel } from "./composerPictures.ts";
import { attachmentPath, type AttachmentLink } from "./hqChanges.ts";

/** A lowercase UUID, as HQ names an application and a picture. */
const UUID = "[0-9a-f-]{36}";
/** The spec's pattern of a task picture in a brief, and no other: its application's id and its own. */
const TASK_PICTURE = new RegExp(
  `!\\[[^\\]\\n]*\\]\\(/api/apps/(${UUID})/tasks/attachments/(${UUID})\\)`,
  "gu",
);

const LABEL = /^\[Picture (\d+)\]$/u;

/** A picture a brief names: HQ's application and picture ids, and where HQ serves it. */
export interface TaskPicture {
  readonly appId: string;
  readonly id: string;
  readonly path: string;
}

/** A task picture as a reader asks HQ for it: its application's id and its own. */
export type TaskPictureLink = Pick<TaskPicture, "appId" | "id">;

/** Where HQ serves a task picture, to whoever reads the application's Board. */
export const taskPicturePath = (appId: string, id: string): string =>
  `/api/apps/${appId}/tasks/attachments/${id}`;

/** A picture HQ keeps, as a reader asks for it: a change's, or a task's (no repository). */
export type HqPictureLink = AttachmentLink | TaskPictureLink;

/** Where HQ serves a picture, to whoever reads its change or its application's Board. */
export const hqPicturePath = (link: HqPictureLink): string =>
  "repo" in link
    ? attachmentPath(link.appId, link.repo, link.number, link.id)
    : taskPicturePath(link.appId, link.id);

/** A task picture as its brief names it: its markdown line. */
export const taskPictureMarkdown = (n: number, path: string): string =>
  `![Picture ${String(n)}](${path})`;

interface Found {
  readonly picture: TaskPicture;
  readonly start: number;
  readonly end: number;
}

function found(brief: string): ReadonlyArray<Found> {
  return [...brief.matchAll(TASK_PICTURE)].map((match) => ({
    picture: { appId: match[1]!, id: match[2]!, path: taskPicturePath(match[1]!, match[2]!) },
    start: match.index,
    end: match.index + match[0].length,
  }));
}

/** The pictures a brief names, in the order it names them. */
export function briefPictures(brief: string): ReadonlyArray<TaskPicture> {
  return found(brief).map((each) => each.picture);
}

/** A brief's text with each picture's markdown put by `place`, its label on a line of its own. */
function replaced(brief: string, place: (index: number) => string): string {
  let text = "";
  let at = 0;
  found(brief).forEach((each, index) => {
    text += brief.slice(at, each.start);
    at = each.end;
    // A label is a line of its own: the words around it on its line go to the lines beside it.
    const lineStart = text.length === 0 || text.endsWith("\n");
    const lineEnd = each.end === brief.length || brief[each.end] === "\n";
    text += `${lineStart ? "" : "\n"}${place(index)}${lineEnd ? "" : "\n"}`;
  });
  return text + brief.slice(at);
}

/** A part of a brief as a person reads it: its words, or the pictures that stand together there. */
export type BriefPart =
  | { readonly kind: "words"; readonly text: string }
  | {
      readonly kind: "pictures";
      /** Each picture with its number among the brief's pictures, from 1. */
      readonly pictures: ReadonlyArray<{ readonly n: number; readonly picture: TaskPicture }>;
    };

/**
 * A brief as a person reads it: its words and its pictures in the order it holds them, the
 * pictures where their markdown stood and never that markdown; pictures with nothing but
 * whitespace between them stand together. Words keep their own lines, without the blank lines a
 * picture stood between.
 */
export function briefParts(brief: string): ReadonlyArray<BriefPart> {
  const parts: BriefPart[] = [];
  let at = 0;
  const words = (text: string) => {
    const trimmed = text.replace(/^\s*\n|\s+$/gu, "");
    if (trimmed.trim() !== "") parts.push({ kind: "words", text: trimmed });
  };
  found(brief).forEach((each, index) => {
    const between = brief.slice(at, each.start);
    at = each.end;
    const last = parts.at(-1);
    const picture = { n: index + 1, picture: each.picture };
    if (last?.kind === "pictures" && between.trim() === "") {
      parts[parts.length - 1] = { kind: "pictures", pictures: [...last.pictures, picture] };
      return;
    }
    words(between);
    parts.push({ kind: "pictures", pictures: [picture] });
  });
  words(brief.slice(at));
  return parts;
}

/**
 * A picture a task's brief names, as HQ answered a Mate for it (`GET /api/mate/tasks/attachments/
 * :id`): its bytes and their type; `gone`, HQ has none of that id for this Mate's application;
 * `too-large`, past what a turn takes of one picture (`PROVIDER_SEND_TURN_MAX_IMAGE_BYTES`), left
 * unread; `unreachable`, no answer HQ gave.
 */
export type TaskPictureFetch =
  | { readonly kind: "read"; readonly bytes: Uint8Array; readonly mimeType: string }
  | { readonly kind: "gone" }
  | { readonly kind: "too-large" }
  | { readonly kind: "unreachable" };

/** Whether the agent is given a picture of its brief: given, gone from HQ, or not read now. */
export type BriefPictureRead = "given" | "gone" | "unread";

/** What the agent reads where a picture of its brief stood that it is not given. */
export const PICTURE_GONE = "[A picture stood here; it is gone]";
export const PICTURE_UNREAD = "[A picture stood here; it could not be read]";

/**
 * A brief as its agent reads it: each picture where it stood as its label on a line of its own,
 * `[Picture n]`, numbered as the pictures it is given are (its n-th picture attachment is picture
 * n), and one it is not given as a line saying why. `read` answers for each picture of
 * `briefPictures(brief)`, by its index.
 */
export function briefForAgent(brief: string, read: (index: number) => BriefPictureRead): string {
  let given = 0;
  return replaced(brief, (index) => {
    const answer = read(index);
    if (answer !== "given") return answer === "gone" ? PICTURE_GONE : PICTURE_UNREAD;
    given += 1;
    return pictureLabel(given);
  });
}

/**
 * The brief a put sends: the composer's text (`materializePicturePrompt`) with each picture's label,
 * `[Picture n]` on a line of its own and in order, written as its picture's markdown with
 * `paths[n - 1]`. A label past `paths` stays words, as the composer's reader leaves it.
 */
export function briefWithPictures(text: string, paths: ReadonlyArray<string>): string {
  let next = 1;
  return text
    .split("\n")
    .map((line) => {
      const label = LABEL.exec(line);
      const path = paths[next - 1];
      if (label === null || Number(label[1]) !== next || path === undefined) return line;
      next += 1;
      return taskPictureMarkdown(next - 1, path);
    })
    .join("\n");
}
