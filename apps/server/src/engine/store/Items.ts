/** What was said, asked and done in a conversation (`engine_item`), as the engine's readers ask it; the windows' items are `WindowItems`, one item whole is `ItemContents`. */

/** An item as every reader of whole items reads it. */
export interface ItemRow {
  readonly item_id: string;
  readonly conversation_id: string;
  readonly run_id: string | null;
  readonly kind: string;
  readonly by_json: string;
  readonly body_json: string;
  readonly opened_seq: number;
  readonly rev: number;
  readonly at: number;
}
