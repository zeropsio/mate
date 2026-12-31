/**
 * crewPictures — the pictures handed along with words inside a crew: what the Mate gives a crewmate
 * or the lead (`crew_answer`, `crew_tell_lead`), and what a crewmate shows with its report
 * (`crew_report`).
 *
 * Each is named by its file, read here once and sent as a person's attached picture is, so whoever
 * judges a look sees it, not a description of it. No file is written for the crew: a copy of one in
 * a checkout could be taken by git, and one a builder left in its own folder is gone once that
 * folder is cleaned.
 *
 * @module crewPictures
 */
import {
  PROVIDER_SEND_TURN_MAX_IMAGE_BYTES,
  type UploadChatImageAttachment,
} from "@t3tools/contracts";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

/** A picture that could not be handed over, in the words its sender reads. */
export class CrewPictureUnread extends Data.TaggedError("CrewPictureUnread")<{
  readonly message: string;
}> {}

/** The file a named picture is, or why its sender may not show it. */
export type CrewPictureFile = { readonly path: string } | { readonly refused: string };

const startsWith = (bytes: Uint8Array, at: number, text: string): boolean =>
  [...text].every((letter, index) => bytes[at + index] === letter.charCodeAt(0));

/** What a file is by its first bytes, never by its name: of the kinds every agent can look at. */
export const pictureTypeOf = (bytes: Uint8Array): string | null => {
  if (bytes[0] === 0x89 && startsWith(bytes, 1, "PNG")) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (startsWith(bytes, 0, "RIFF") && startsWith(bytes, 8, "WEBP")) return "image/webp";
  if (startsWith(bytes, 0, "GIF8")) return "image/gif";
  return null;
};

/** The named pictures, read whole or not at all: a message never goes with some of them missing. */
export const readCrewPictures = Effect.fn("readCrewPictures")(function* (
  named: ReadonlyArray<string>,
  fileOf: (name: string) => CrewPictureFile,
) {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  return yield* Effect.forEach(
    [...new Set(named)],
    (name) =>
      Effect.gen(function* () {
        const file = fileOf(name);
        if ("refused" in file) return yield* new CrewPictureUnread({ message: file.refused });
        const unread = () => new CrewPictureUnread({ message: `${name} could not be read.` });
        const { size } = yield* files.stat(file.path).pipe(Effect.mapError(unread));
        if (Number(size) > PROVIDER_SEND_TURN_MAX_IMAGE_BYTES) {
          return yield* new CrewPictureUnread({
            message: `${name} is larger than ${PROVIDER_SEND_TURN_MAX_IMAGE_BYTES / 1024 / 1024} MB: make it smaller.`,
          });
        }
        const bytes = yield* files.readFile(file.path).pipe(Effect.mapError(unread));
        const mimeType = pictureTypeOf(bytes);
        if (mimeType === null) {
          return yield* new CrewPictureUnread({
            message: `${name} is no picture: only PNG, JPEG, WebP and GIF go along.`,
          });
        }
        return {
          type: "image",
          name: path.basename(name),
          mimeType,
          sizeBytes: bytes.byteLength,
          dataUrl: `data:${mimeType};base64,${Buffer.from(bytes).toString("base64")}`,
        } satisfies UploadChatImageAttachment;
      }),
    { concurrency: 2 },
  );
});

/** The pictures a message brought, by their names: a person's item alone holds any. */
const picturesBrought = (item: string): ReadonlySet<string> => {
  const { kind, attachments } = JSON.parse(item) as {
    readonly kind?: unknown;
    readonly attachments?: ReadonlyArray<{ readonly name: string }>;
  };
  return new Set(kind === "person" ? attachments?.map(({ name }) => name) : []);
};

/**
 * The shots of `named` that are the conversation's own: a browser call in these records took it, its
 * answer naming the picture it kept (`"picture":"shot-3"`) as a string inside the record's JSON, or
 * a message to it brought it. Words that only mention one do not count: a crewmate reads another's
 * shot number in a report.
 */
export const shotsInRecord = (
  records: ReadonlyArray<{
    readonly text: string;
    readonly words: boolean;
    /** The words alone, of an item too long for its record: no JSON. */
    readonly plain?: true;
  }>,
  named: ReadonlyArray<string>,
): ReadonlySet<string> => {
  const brought = records.flatMap(({ text, words, plain }) =>
    words && plain !== true ? [picturesBrought(text)] : [],
  );
  return new Set(
    named.filter(
      (shot) =>
        brought.some((pictures) => pictures.has(shot)) ||
        records.some(
          ({ text, words }) =>
            !words && new RegExp(`picture[\\\\"]+:\\s*[\\\\"]+${shot}[\\\\"]`, "u").test(text),
        ),
    ),
  );
};
