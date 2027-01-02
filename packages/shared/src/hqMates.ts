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
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";

import { ConversationAgent, ConversationRow, ThreadId } from "@t3tools/contracts";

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
   * sent only while true.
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
  subjectAssistant,
  snippet,
  at,
  stands,
  askedAt,
  awaits,
  pause,
  liveStep,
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
  subjectAssistant,
  snippet,
  at,
  stands,
  askedAt,
  awaits,
  pause,
  liveStep,
});
export type NavigationConversationRow = typeof NavigationConversationRow.Type;
/** An engine Mate's rows as navigation carries them. */
export const NavigationConversations = Schema.Array(NavigationConversationRow).check(
  Schema.isMaxLength(MATE_OVERVIEW_CONVERSATIONS_MAX),
);

/**
 * What a Mate asks of the reader on its own, as HQ names it for whoever may answer: a question to
 * another Mate that waits for their Send (`send:<proposal id>`), until somebody decides it; a question
 * about a repository's GitHub its own person may not answer (`origin:<request id>`, `mirror:<request
 * id>`), asked of an Owner or Admin, and told to its own person as waiting for them (`origin-held`,
 * `mirror-held`).
 */
const HqMateSendAsk = Schema.Struct({
  kind: Schema.Literal("send"),
  since: Schema.String,
  /** The asked Mate's name. */
  title: Schema.String,
  /** The asked Mate's project. */
  mate: Schema.String,
  /** The asking Mate's conversation, which shows the card. */
  conversation: Schema.String,
});
const HqMateRepoAsk = Schema.Struct({
  kind: Schema.Literals(["origin", "mirror", "origin-held", "mirror-held"]),
  since: Schema.String,
  /** The repository: `owner/name` of the origin, or the project's own that asks to be connected. */
  title: Schema.String,
  conversation: Schema.String,
});
export const HqMateAsk = Schema.Union([HqMateSendAsk, HqMateRepoAsk]);
export type HqMateAsk = typeof HqMateAsk.Type;
const readMateAsk = Schema.decodeUnknownOption(HqMateAsk);
/** A Mate's asks by key: one this build cannot read is left out, never the others with it. */
export const HqMateAsks = Schema.Record(Schema.String, Schema.Unknown).pipe(
  Schema.decodeTo(
    Schema.Record(Schema.String, HqMateAsk),
    SchemaTransformation.transform({
      decode: (entries) =>
        Object.fromEntries(
          Object.entries(entries).flatMap(([key, raw]) => {
            const ask = readMateAsk(raw);
            return Option.isSome(ask) ? [[key, ask.value] as const] : [];
          }),
        ),
      encode: (asks) => asks,
    }),
  ),
);

/** A Mate as a reader observes it: its presence, and the sections of its report HQ holds. */
export const MateLiveView = Schema.Struct({
  presence: MatePresence,
  identity: Schema.optionalKey(MateSummaryIdentity),
  mainConversation: MateOverviewSections.fields.mainConversation,
  logins: MateOverviewSections.fields.logins,
  crew: MateOverviewSections.fields.crew,
  conversations: Schema.optionalKey(NavigationConversations),
  asks: Schema.optionalKey(HqMateAsks),
});
export type MateLiveView = typeof MateLiveView.Type;

/** The Mate's own conversation by its id; none where its report names none. */
export const mainThreadOf = (
  mate: Pick<MateLiveView, "mainConversation"> | null | undefined,
): ThreadId | undefined =>
  mate?.mainConversation == null ? undefined : ThreadId.make(mate.mainConversation);

/**
 * The row of the Mate's own conversation, which `mainConversation` names; none where the report
 * names none, or HQ holds no row of it.
 */
export const mainRowOf = (
  mate: Pick<MateLiveView, "mainConversation" | "conversations"> | null | undefined,
): NavigationConversationRow | undefined =>
  mate?.mainConversation == null
    ? undefined
    : mate.conversations?.find((row) => String(row.conversationId) === mate.mainConversation);
