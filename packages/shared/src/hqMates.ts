/**
 * A Mate as HQ hands it to a reader: its presence, HQ's own, and the sections of its report the
 * reader renders, carried on the organization's navigation as the Mate's summary
 * (`zeropsio/mate-hq:spec/protocol.md` "Scope positions", the `mate:<projectId>` key).
 *
 * A Mate's presence is HQ's own: whether one of its links is open, since when, and where its
 * report comes from.
 *
 * @module hqMates
 */
import * as Schema from "effect/Schema";

import { ConversationAgent, ConversationRow } from "@t3tools/contracts";

import {
  MATE_OVERVIEW_CONVERSATIONS_MAX,
  OverviewIdentity,
  MateOverviewSections,
} from "./mateLink.ts";

export const MatePresence = Schema.Struct({
  /** One of the Mate's links to HQ is open. */
  online: Schema.Boolean,
  /** When `online` last changed: ISO. */
  since: Schema.String,
  /**
   * `live`: sent on the open link. `stored`: read back from HQ's store while the Mate is offline.
   * `none`: online with no overview sent — a Mate from before the overview.
   */
  overview: Schema.Literals(["live", "stored", "none"]),
  /**
   * The Mate announced a restart (or its update) and HQ holds its link's place while it comes back:
   * sent only while true. Absent from an HQ that does not announce restarts.
   */
  restarting: Schema.optionalKey(Schema.Boolean),
  /**
   * Beside `restarting`: the Mate went away for its update (its release loader switching it in
   * place, its link closed `4012`), not for a restart. Absent for a restart.
   */
  restartFor: Schema.optionalKey(Schema.Literal("update")),
});
export type MatePresence = typeof MatePresence.Type;

/** The identity a reader reads of a Mate's report, each field absent where the Mate sent none. */
export const MateSummaryIdentity = Schema.Struct({
  environmentId: Schema.optionalKey(OverviewIdentity.fields.environmentId),
  serverVersion: Schema.optionalKey(OverviewIdentity.fields.serverVersion),
  runsWithoutSignIn: OverviewIdentity.fields.runsWithoutSignIn,
  signIn: OverviewIdentity.fields.signIn,
  board: OverviewIdentity.fields.board,
  /**
   * The previews it builds, by protocol: from `MATE_PREVIEWS_PROTOCOL.wake` it wakes asleep ones,
   * from `pools` asleep dev copies too.
   */
  previews: OverviewIdentity.fields.previews,
});
export type MateSummaryIdentity = typeof MateSummaryIdentity.Type;

const {
  conversationId,
  state,
  activeRunId,
  latestRun,
  subject,
  subjectFrom,
  subjectTask,
  subjectNotice,
  snippet,
  at,
  askedAt,
  awaits,
  pause,
} = ConversationRow.fields;
/**
 * A conversation row as navigation carries it (wire 11): what the menu, the Mate's activity and its
 * limit draw, its agent only by its driver. Its revision, run status, leases, mode and taken tasks
 * are the Mate's own link's, and a row HQ still sends whole reads the same.
 */
export const NavigationConversationRow = Schema.Struct({
  conversationId,
  agent: Schema.NullOr(Schema.Struct({ driver: ConversationAgent.fields.driver })),
  state,
  activeRunId,
  latestRun,
  subject,
  subjectFrom,
  subjectTask,
  subjectNotice,
  snippet,
  at,
  askedAt,
  awaits,
  pause,
});
export type NavigationConversationRow = typeof NavigationConversationRow.Type;
/** An engine Mate's rows as navigation carries them. */
export const NavigationConversations = Schema.Array(NavigationConversationRow).check(
  Schema.isMaxLength(MATE_OVERVIEW_CONVERSATIONS_MAX),
);

/** A Mate as a reader observes it: its presence, and the sections of its report HQ holds. */
export const MateLiveView = Schema.Struct({
  presence: MatePresence,
  identity: Schema.optionalKey(MateSummaryIdentity),
  main: MateOverviewSections.fields.main,
  threads: MateOverviewSections.fields.threads,
  logins: MateOverviewSections.fields.logins,
  crew: MateOverviewSections.fields.crew,
  conversations: Schema.optionalKey(NavigationConversations),
});
export type MateLiveView = typeof MateLiveView.Type;
