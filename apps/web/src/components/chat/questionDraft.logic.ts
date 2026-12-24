import type { PendingUserInput } from "@t3tools/client-runtime/pending-requests";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

/**
 * A question by its turn and its words. A Mate that restarts while its question waits (an update, a
 * crash) asks the same one again in the same turn under a new request, so what the person began for
 * it is found by these, not by the request's id; the same words in a later turn are a new question.
 */
export const askedKey = ({
  turnId,
  questions,
}: Pick<PendingUserInput, "turnId" | "questions">): string =>
  JSON.stringify([turnId, ...questions.map(({ id, question }) => [id, question])]);

/** The head of a question's card. A reader of a colleague's Mate is never the one it waits for. */
export const questionHead = (who: string, answers: boolean): string =>
  answers ? `${who} waits for your answer` : `${who} waits for an answer`;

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
