/** What an agent asks a person (`engine_request`, `engine_unnamed_start`). */

/** A request as the wire reads it. */
export interface RequestRow {
  readonly request_id: string;
  readonly conversation_id: string;
  readonly run_id: string;
  readonly seq: number;
  readonly rev: number;
  readonly at: number;
  readonly ask_json: string;
  readonly answerable: number;
  readonly state: string;
  readonly principal_json: string;
  readonly answer_json: string | null;
}
