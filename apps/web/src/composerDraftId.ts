import * as Schema from "effect/Schema";

/** The key of a draft session: a conversation being written before it has a thread. */
export const DraftId = Schema.String.pipe(Schema.brand("DraftId"));
export type DraftId = typeof DraftId.Type;
