import type { UserInputQuestion } from "@t3tools/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

/**
 * A question by what it asks. A Mate that restarts while its question waits (an update, a crash)
 * asks the same one again under a new request, so what the person began for it is found by its
 * words, not by the request's id.
 */
export const askedKey = (questions: ReadonlyArray<UserInputQuestion>): string =>
  JSON.stringify(questions.map(({ id, question }) => [id, question]));

/** A file of an answer as this browser keeps it: its finished upload, never its bytes. */
const KeptQuestionFile = Schema.Struct({
  questionId: Schema.String,
  type: Schema.Literals(["image", "file"]),
  id: Schema.String,
  name: Schema.String,
  mimeType: Schema.String,
  sizeBytes: Schema.Number,
  uploaded: Schema.Struct({
    environmentId: Schema.String,
    attachmentId: Schema.String,
    uploadedAt: Schema.Number,
  }),
});
export type KeptQuestionFile = typeof KeptQuestionFile.Type;

const KeptQuestionFiles = Schema.Struct({
  asked: Schema.String,
  files: Schema.Array(KeptQuestionFile),
});
const decodeKeptQuestionFiles = Schema.decodeUnknownOption(KeptQuestionFiles);

/** The files kept for the question `asked`: none from another question's record or an unreadable one. */
export function keptFilesFor(record: unknown, asked: string): ReadonlyArray<KeptQuestionFile> {
  const kept = Option.getOrNull(decodeKeptQuestionFiles(record));
  return kept?.asked === asked ? kept.files : [];
}
