/** The runs, the turns filed to them and what they count (`engine_run`, `engine_filed_turn`, `engine_run_tally`). */

/** A run as the wire reads it: its whole row. */
export interface WireRunRow {
  readonly run_id: string;
  readonly conversation_id: string;
  readonly ordinal: number;
  readonly seq: number;
  readonly rev: number;
  readonly trigger_json: string;
  readonly joins: string | null;
  readonly principal_json: string;
  readonly state: string;
  readonly maintenance: number;
  readonly waiting_on: string | null;
  readonly stop_asked_json: string | null;
  readonly end_json: string | null;
  readonly end_source: string | null;
  readonly session_id: string | null;
  readonly provider_turn_id: string | null;
  readonly queued_at: number;
  readonly admitted_at: number | null;
  readonly started_at: number | null;
  readonly ended_at: number | null;
  readonly unresponsive_since: number | null;
  readonly agent_json: string | null;
  readonly about_json: string | null;
}

/** A run as a conversation view reads it. */
export interface ViewRunRow {
  readonly run_id: string;
  readonly ordinal: number;
  readonly state: string;
  readonly trigger_json: string;
  readonly principal_json: string;
  readonly end_json: string | null;
  readonly end_source: string | null;
  readonly queued_at: number;
  readonly admitted_at: number | null;
  readonly started_at: number | null;
  readonly ended_at: number | null;
  readonly unresponsive_since: number | null;
  readonly stop_asked_json: string | null;
}

/** A run's end as `runOf` reads it. */
export interface RunEndRow {
  readonly run_id: string;
  readonly end_json: string | null;
  readonly end_source: string | null;
  readonly started_at: number | null;
  readonly principal_json: string;
  readonly stop_asked_json: string | null;
}
