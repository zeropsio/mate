/**
 * Mate messages: a person's Mates write to each other across projects, through HQ. One Mate asks
 * (`ask`); the asked Mate's turn that wrote the answer ends and HQ makes its answer (`answer`) from
 * it, back to the asker. What the asked Mate writes later on work that turn left running goes back
 * as a follow-up (`follow-up`), a second message on the same ask. HQ also sends a notice about a
 * change or a service. Messages are worked as runs in the receiving Mate's
 * conversation, using its owner's agent login. A conflict notice can settle before opening a run.
 *
 * The frames that carry them on the Mate's link are typed in `@t3tools/shared/mateLink`; the
 * contract shared with HQ and zcp is `zeropsio/mate-hq:spec/protocol.md` ("Mate messages").
 *
 * @module mateMessage
 */
import * as Schema from "effect/Schema";

import { NotePicture } from "./assetReference.ts";

/**
 * The protocol a Mate that takes messages advertises in its overview (`identity.messages`): 5 reads
 * a refusal notice, which HQ sends no link below it; 6 admits a handed-over Draft's own conflict
 * notice (`version` 0), which HQ keeps for no Mate below it; 7 reads what a forced Merge's checks did on
 * main (`mergedChecks`), which HQ sends no link below it; 8 reads a service the project was made with that did not
 * come up (`service`), which HQ sends no link below it; 9 reads an ask of a person's connected
 * assistant (`assistant`): an older Mate refuses it (`message-refused`) and HQ sends it again after
 * that Mate's update.
 */
export const MATE_MESSAGES_PROTOCOL = 9;

/** How long a conversation shows it waits for another Mate's answer at most. */
export const MATE_ANSWER_WAIT_MS = 24 * 60 * 60_000;

/** The most of a run's answer an ended ask carries back, in characters, before "…". */
export const MATE_MESSAGE_ANSWER_MAX = 8000;

const NOTICE = "notice";

/** An ask, its answer, a follow-up to that answer, or a notice from HQ. */
export const MateMessageKind = Schema.Literals(["ask", "answer", "follow-up", NOTICE]);
export type MateMessageKind = typeof MateMessageKind.Type;

/** How the run a message started ended; `declined`: the Mate would not work it. */
export const MateMessageEnd = Schema.Literals([
  "answered",
  "failed",
  "stopped",
  "declined",
  "not-admitted",
]);
export type MateMessageEnd = typeof MateMessageEnd.Type;

/** Why a taken check notice could not be worked. */
export const MateMessageNotAdmittedReason = Schema.Literals(["no-agent", "usage-limit"]);
export type MateMessageNotAdmittedReason = typeof MateMessageNotAdmittedReason.Type;

/** The Mate a message comes from, as HQ names it: `""` where HQ holds no name. */
export const MateMessageFrom = Schema.Struct({
  projectId: Schema.String,
  projectName: Schema.String,
  mateName: Schema.String,
});
export type MateMessageFrom = typeof MateMessageFrom.Type;

/**
 * The connected assistant an ask comes from (an AI app outside Mate its person let ask their
 * Mates), by the name it gives itself: "ChatGPT", "Claude". It asks for the person who connected
 * it (`fromOwner`).
 */
export const MateMessageAssistant = Schema.Struct({ name: Schema.String });
export type MateMessageAssistant = typeof MateMessageAssistant.Type;

/**
 * HQ's mark that a person approved sending an ask, named by its approval's id, and who approved it
 * (`by`, their Zerops user id; absent from an approval kept without one): shown, never acted on; it
 * grants nothing.
 */
export const MateMessageApproval = Schema.Struct({
  id: Schema.String,
  by: Schema.optionalKey(Schema.String),
});

const noticeChangeFields = {
  appId: Schema.String,
  repo: Schema.String,
  number: Schema.Int,
  branch: Schema.String,
  head: Schema.String,
};

/** A failing GitHub check run a check notice lists: GitHub's name, conclusion and page. */
export const MateNoticeCheck = Schema.Struct({
  name: Schema.String,
  /** As GitHub gave it: `failure`, `timed_out`, `cancelled`, `action_required`… */
  conclusion: Schema.String,
  url: Schema.String,
});
export type MateNoticeCheck = typeof MateNoticeCheck.Type;

const CheckNotice = Schema.Struct({
  ...noticeChangeFields,
  failed: Schema.Array(Schema.Literals(["preview-build", "github"])),
  buildId: Schema.optionalKey(Schema.String),
  /** The failing checks of a GitHub failure, in HQ's order; absent without any. */
  checks: Schema.optionalKey(Schema.Array(MateNoticeCheck)),
});
export const MateConflictNotice = Schema.Struct({
  ...noticeChangeFields,
  conflict: Schema.Struct({
    version: Schema.Int,
    paths: Schema.Array(Schema.String),
    /** The change's head in each repository when HQ judged it; absent from an HQ that names `head` alone. */
    heads: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
    /** Each repository it clashes in, in merge order, with the paths there; absent as `heads`. */
    clashes: Schema.optionalKey(
      Schema.Array(Schema.Struct({ repo: Schema.String, paths: Schema.Array(Schema.String) })),
    ),
  }),
});
export type MateConflictNotice = typeof MateConflictNotice.Type;
/**
 * Core's refusal to merge the Mate's setup change at its head, one its Mate repairs on the branch, or, with
 * `mergeStopped`, a Merge of the Mate's change that stopped at `repo` and needs work in the branch.
 */
export const MateRefusalNotice = Schema.Struct({
  ...noticeChangeFields,
  /** Core's word, as the change's `verdict` carries it: `conflict`, `files_past_bound`…; the attempt's reason where a Merge stopped. */
  refused: Schema.String,
  /** A Merge stopped for a reason its branch must repair: the Mate hears it whoever HQ names next. */
  mergeStopped: Schema.optionalKey(Schema.Literal(true)),
});
export type MateRefusalNotice = typeof MateRefusalNotice.Type;

/**
 * What a forced Merge ("Merge now, unchecked") met on main after it: GitHub's checks of its merge commit
 * (`head`) on `branch` failed (`failed`, the first ones in `checks`), or HQ's watch ended unread. The change is
 * merged; the Mate tells its person and fixes it in a new Draft only when asked.
 */
export const MateMergedChecksNotice = Schema.Struct({
  ...noticeChangeFields,
  mergedChecks: Schema.Literals(["failed", "unread"]),
  /** The failing checks on the merge commit, in HQ's order, as a check notice lists them. */
  checks: CheckNotice.fields.checks,
});
export type MateMergedChecksNotice = typeof MateMergedChecksNotice.Type;

/**
 * A person's comment on the Mate's own open change, a change sent back with a note among them, in the repository the
 * change holds work in. HQ sends an empty `failed` beside it for a Mate that reads no comment; nothing here reads it.
 */
export const MateCommentNotice = Schema.Struct({
  ...noticeChangeFields,
  commentId: Schema.String,
});
export type MateCommentNotice = typeof MateCommentNotice.Type;

/** A service the Mate's project was made with that did not come up: the Zerops process that failed and its code. */
export const MateServiceNotice = Schema.Struct({
  service: Schema.Struct({
    name: Schema.String,
    serviceId: Schema.String,
    processId: Schema.String,
    /** Zerops' error code, `zeropsYamlSetupNotFound`; absent where the process gave none. */
    code: Schema.optionalKey(Schema.String),
  }),
});
export type MateServiceNotice = typeof MateServiceNotice.Type;

/** The change or the service HQ's notice concerns and what HQ asks the Mate to fix. */
export const MateMessageAbout = Schema.Union([
  // Ahead of the check notice, whose `failed` a comment carries for a Mate that reads no comment.
  MateCommentNotice,
  CheckNotice,
  MateConflictNotice,
  MateRefusalNotice,
  MateMergedChecksNotice,
  MateServiceNotice,
]);

/**
 * Why a change's notice (a conflict, a refusal or a failed check) closed before opening a run. This is part of the
 * timeline item only. `not-asked`: a refusal or a clash of the head its change still stands at, whose
 * repair HQ asks of someone other than its Mate: nothing changed, and it is not the Mate's.
 */
export const MateNoticeSettlement = Schema.Literals(["merged", "closed", "obsolete", "not-asked"]);
export type MateNoticeSettlement = typeof MateNoticeSettlement.Type;

const peerFields = {
  kind: Schema.Literals(["ask", "answer", "follow-up"]),
  from: MateMessageFrom,
};
/** An ask of a connected assistant: no sending Mate, the assistant and the person it asks for. */
const assistantFields = {
  kind: Schema.Literal("ask"),
  assistant: MateMessageAssistant,
  /** The Zerops user id of the person who connected the assistant; absent where HQ named none. */
  fromOwner: Schema.optionalKey(Schema.String),
};
const noticeFields = {
  kind: Schema.Literal(NOTICE),
  about: MateMessageAbout,
};
const itemFields = {
  id: Schema.String,
  inReplyTo: Schema.optionalKey(Schema.String),
  end: Schema.optionalKey(MateMessageEnd),
  approval: Schema.optionalKey(MateMessageApproval),
};
const messageFields = {
  ...itemFields,
  chainId: Schema.String,
  hop: Schema.Int,
  words: Schema.String,
  attachment: Schema.optionalKey(Schema.Struct({ title: Schema.String, text: Schema.String })),
  /** The Zerops user id of the asking Mate's owner when it was sent; absent while it had none. */
  fromOwner: Schema.optionalKey(Schema.String),
  sentAt: Schema.String,
};

/**
 * A picture an answer's or a follow-up's words show, as the link names it: the target its words
 * show it by (`![what](shot-3)`) and HQ's id of its bytes, read once through the Mate door
 * (`zeropsio/mate-hq:spec/mate-link.md`, _Mate messages_, Pictures).
 */
export const MateMessagePicture = Schema.Struct({ target: Schema.String, id: Schema.String });
export type MateMessagePicture = typeof MateMessagePicture.Type;

/** A message as HQ delivers it on the link (`message` frame). */
export const MateMessage = Schema.Union([
  Schema.Struct({
    ...messageFields,
    ...peerFields,
    /** The Zerops user id of who asked for the work it came from; absent: nobody is known. */
    askedBy: Schema.optionalKey(Schema.String),
    /** The pictures its words show that HQ carries with them; the words alone where none. */
    pictures: Schema.optionalKey(Schema.Array(MateMessagePicture)),
  }),
  Schema.Struct({ ...messageFields, ...assistantFields }),
  Schema.Struct({ ...messageFields, ...noticeFields }),
]);
export type MateMessage = typeof MateMessage.Type;

/**
 * What a message's conversation item carries (`ItemBody.person.from.message`): shown as
 * the sending Mate's row, the connected assistant's or HQ's notice, never as the person's words.
 */
export const MateMessageItem = Schema.Union([
  Schema.Struct({
    ...itemFields,
    ...peerFields,
    /** The pictures its words show that reached this Mate, kept here, by the target they name. */
    pictures: Schema.optionalKey(Schema.Array(NotePicture)),
  }),
  Schema.Struct({ ...itemFields, ...assistantFields }),
  Schema.Struct({
    ...itemFields,
    ...noticeFields,
    settled: Schema.optionalKey(MateNoticeSettlement),
  }),
]);
export type MateMessageItem = typeof MateMessageItem.Type;

export type MateCheckNotice = typeof CheckNotice.Type;

export type MateSettledNoticeItem = Extract<MateMessageItem, { kind: "notice" }> & {
  readonly about: MateCheckNotice | MateConflictNotice | MateRefusalNotice;
  readonly settled: MateNoticeSettlement;
};

/**
 * The item a message's run opens with: its id and kind, the notice's change or the sender and
 * message details, never its words.
 */
export const mateMessageItemOf = (
  message: MateMessage,
  /** The pictures its words show that were kept here as it was taken. */
  pictures: ReadonlyArray<NotePicture> = [],
): MateMessageItem => {
  if (message.kind === NOTICE) return { id: message.id, kind: message.kind, about: message.about };
  if ("assistant" in message)
    return {
      id: message.id,
      kind: message.kind,
      assistant: { name: message.assistant.name },
      ...(message.fromOwner === undefined ? {} : { fromOwner: message.fromOwner }),
    };
  return {
    id: message.id,
    kind: message.kind,
    ...(message.inReplyTo === undefined ? {} : { inReplyTo: message.inReplyTo }),
    from: message.from,
    ...(message.end === undefined ? {} : { end: message.end }),
    ...(message.kind === "ask" && message.approval !== undefined
      ? {
          approval: {
            id: message.approval.id,
            ...(message.approval.by === undefined ? {} : { by: message.approval.by }),
          },
        }
      : {}),
    ...(pictures.length === 0 ? {} : { pictures }),
  };
};

/**
 * A Mate's own name and its project's, as HQ names them. HQ names a Mate by its project's whole
 * name ("Notes App - Mavi") and leaves `projectName` empty: the Mate is then what follows
 * the last " - ", its project what comes before. Either is `""` where nothing names it.
 */
export const mateMessageNamesOf = (
  who: Pick<MateMessageFrom, "mateName" | "projectName">,
): { readonly mate: string; readonly project: string } => {
  const mate = who.mateName.trim();
  const project = who.projectName.trim();
  if (project !== "") return { mate, project };
  const cut = mate.lastIndexOf(" - ");
  if (cut <= 0) return { mate, project };
  const own = mate.slice(cut + 3).trim();
  return own === "" ? { mate, project } : { mate: own, project: mate.slice(0, cut).trim() };
};

/**
 * How a message that is no notice names its sender: a connected assistant by the name it gives
 * itself, "An assistant" where it gave none; a Mate by its name, else its project's, else "Another
 * Mate".
 */
export const mateMessageSenderName = (
  message:
    | { readonly assistant: MateMessageAssistant }
    | { readonly from: MateMessageFrom; readonly assistant?: undefined },
): string => {
  if (message.assistant !== undefined) return message.assistant.name.trim() || "An assistant";
  const { mate, project } = mateMessageNamesOf(message.from);
  return mate || project || "Another Mate";
};

export const mateMessageVerb = (
  message: Pick<Exclude<MateMessageItem, { kind: "notice" }>, "kind" | "end">,
): "asked" | "answered" | "did not answer" | "followed up" => {
  if (message.kind === "ask") return "asked";
  if (message.kind === "follow-up") return "followed up";
  return message.end === "declined" ? "did not answer" : "answered";
};

/** The heading used wherever a notice's conversation is shown. */
export const mateMessageNoticeHeading = (
  about:
    | Pick<typeof CheckNotice.Type, "number" | "failed">
    | Pick<MateConflictNotice, "number" | "conflict">
    | Pick<MateRefusalNotice, "number" | "refused">
    | Pick<MateMergedChecksNotice, "number" | "repo" | "branch" | "mergedChecks" | "checks">
    | Pick<MateCommentNotice, "number" | "commentId">
    | MateServiceNotice,
  title?: string,
  settled?: MateNoticeSettlement,
): string => {
  if ("service" in about) return `${about.service.name} didn’t build`;
  const name = title?.trim();
  const change = name || `#${about.number}`;
  const reference = name ? `"${name}"` : change;
  // A forced Merge's checks, per repository: that repository merged whatever they did (another of
  // the change's may not have), so no settlement words it.
  if ("mergedChecks" in about) {
    const check = about.checks?.[0]?.name;
    const merged = `Merged ${reference} in ${about.repo}`;
    return about.mergedChecks === "failed"
      ? `${merged} · GitHub's ${check ?? "checks"} failed on ${about.branch}`
      : `${merged} · GitHub's checks on ${about.branch} not read`;
  }
  if (settled === "merged" || settled === "closed")
    return settled === "merged" ? `Merged ${reference}` : `${reference} was dropped`;
  // A comment is of the change, whatever its head came to since.
  if ("commentId" in about) return `New comment on ${change}`;
  // The change moved on before its Mate was told: what happened since, in the product's words.
  if (settled === "obsolete")
    return "refused" in about
      ? `${reference} changed after it couldn’t be merged`
      : "conflict" in about
        ? `${reference} changed after it conflicted with main`
        : `${reference} changed after its checks failed`;
  if ("conflict" in about) return `${change} conflicts with main`;
  if ("refused" in about) return `${change} couldn’t be merged`;
  const previewBuild = about.failed.includes("preview-build");
  const github = about.failed.includes("github");
  if (previewBuild && github)
    return `Preview build failed, and GitHub's checks failed, on ${change}`;
  if (previewBuild) return `Preview build failed with "${change}"`;
  return `GitHub's checks failed on ${change}`;
};
