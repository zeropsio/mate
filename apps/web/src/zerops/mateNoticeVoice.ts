import type { MateHqKey } from "@t3tools/contracts";
import { comingSentence, pressStopped, type ArrivalSubstep } from "./mateArrival";
import {
  COMING_UP_LINE,
  NOT_SET_UP_LINE,
  TAKING_LONGER_LINE,
  mateDeletionWaitLine,
  type MateComing,
  type OperationProgress,
  type SeenDeletion,
} from "@t3tools/client-runtime/data";
import { usageLimitWords } from "@t3tools/client-runtime/data/mateStatus";
import { hqKeyWords } from "./noticeWords";

const UNCERTAIN_RESTART =
  "Zerops did not answer whether it took the restart. Check the Mate before trying again.";
const stoppedRestartWords = (nextAction: string | undefined, reason?: string) =>
  `The Mate was stopped, but it was not started again here${reason === undefined ? "" : `: ${reason.replace(/\.$/, "")}`}. ${nextAction ?? "Start the Mate"}.`;

/** What the person is told of a restart its owner did not take; `null` once Zerops took it. */
export function restartRefusal(progress: OperationProgress): string | null {
  switch (progress.stage) {
    case "refused":
      return progress.reason;
    case "unsent":
      return progress.reason ?? "Zerops did not take the restart. Try again.";
    case "uncertain":
      return UNCERTAIN_RESTART;
    case "unresolved":
      return stoppedRestartWords(progress.nextAction, progress.reason);
    default:
      return null;
  }
}

export interface MateOperationRefusal {
  readonly kind: "retry" | "action";
  readonly details: string;
  readonly receipt?: OperationProgress | undefined;
  /** A retry answers this failed source attempt, not any later attempt. */
  readonly attemptId?: string | undefined;
}

export interface MateArrivalNoticeInput {
  readonly coming: MateComing | undefined;
  readonly progress:
    | {
        readonly startedAt?: string | undefined;
        readonly press?: ReadonlyArray<ArrivalSubstep> | undefined;
      }
    | undefined;
  readonly failureReason?: string | undefined;
  readonly details?: string | undefined;
  readonly attemptId?: string | undefined;
  readonly refusal?: MateOperationRefusal | null | undefined;
}

/** Current source evidence chooses the words; refusals keep their diagnostics collapsed. */
export function mateArrivalNotice(input: MateArrivalNoticeInput) {
  const { coming, progress } = input;
  const running = coming?.kind === "coming";
  const refusal =
    !running &&
    (input.refusal?.kind !== "retry" ||
      (input.attemptId !== undefined && input.refusal.attemptId === input.attemptId))
      ? input.refusal
      : null;
  const receipt = refusal?.receipt;
  const refusalText =
    refusal == null
      ? undefined
      : receipt?.stage === "uncertain"
        ? UNCERTAIN_RESTART
        : receipt?.stage === "unresolved"
          ? stoppedRestartWords(receipt.nextAction)
          : refusal.kind === "retry"
            ? "Zerops didn't accept the setup retry."
            : "The request didn't go through.";
  const secondary =
    refusalText ??
    (coming === undefined
      ? undefined
      : coming.kind === "failed"
        ? (input.failureReason ??
          (coming.verb === "go-to-projects" || coming.verb === "add-credit"
            ? coming.line
            : pressStopped(progress?.press)
              ? NOT_SET_UP_LINE
              : coming.line))
        : coming.line !== COMING_UP_LINE && coming.line !== TAKING_LONGER_LINE
          ? coming.line
          : comingSentence(coming.line === TAKING_LONGER_LINE));
  const details = [
    ...new Set(
      [
        refusal?.details,
        input.details,
        coming?.kind === "failed" ? coming.details : undefined,
        ...(progress?.press
          ?.filter((step) => step.why !== undefined && step.state === "failed")
          .map((step) => `${step.label}: ${step.why}`) ?? []),
      ].filter((value): value is string => value !== undefined && value.length > 0),
    ),
  ].join("\n\n");
  return {
    secondary,
    details: details || undefined,
  };
}

/** The creation page and its design fixtures share the same phrase producer. */
export const comingSentenceOf = (input: MateArrivalNoticeInput) =>
  mateArrivalNotice(input).secondary;

import type { MateRecovery, RecoveryNotice } from "@t3tools/client-runtime/data";
import { accessUncheckedWords, mateUnreachableWords } from "./lastKnownMate.logic";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import { mateNoticeDecision } from "@t3tools/client-runtime/data";
import { serviceStands } from "@t3tools/client-runtime/zerops/platformStatus";
import { restartLine, RESTART_LINES } from "./restartLine";

import {
  reachabilityPhrase,
  reachabilityRefusalWords,
  type MateVoice,
  type MateVoiceInput,
  type Reachability,
} from "@t3tools/client-runtime/zerops/environments";

type SpokenVoice = Exclude<MateVoice, { readonly surface: "none" }> & {
  readonly face?: "idle" | "sleep" | "waking";
  readonly severity?: "info" | "attention" | "danger" | undefined;
  readonly headline?: string;
  /** The source is still opening the conversation; its waiting pose follows readiness. */
  readonly opening?: true;
  /**
   * HQ's words on the last refused attempt to enter the Mate, while it still opens: the opening
   * stage says them in place of its own line (`ConversationOpeningStage`).
   */
  readonly refusal?: string;
  readonly secondary?: string;
  readonly details?: string;
  /** Its container is restarting: its face plays the restart for as long as it lasts. */
  readonly restarting?: true;
  readonly restartLines?: ReadonlyArray<string>;
};

/**
 * Where the web says it: the banner at the top of the composer's card, the stage, or `header`: beside the Mate's
 * name in the conversation's header, where a link that is only reconnecting says so and moves
 * nothing (the owner, 2026-11-10: a notice that pops in over the composer and shifts the whole
 * conversation, twice, for a tab left a minute).
 */
export type WebMateVoice =
  | { readonly surface: "none" }
  | SpokenVoice
  | (Omit<SpokenVoice, "surface"> & { readonly surface: "header" });

/**
 * A link not up yet that may come up within a blip: its first probe unanswered, its container still
 * coming up, or HQ not holding its link yet. Over a shown conversation it waits `linkHeld` to speak.
 */
export function settlesQuietly(reachability: Reachability): boolean {
  return (
    reachability.kind === "not-answering" ||
    reachability.kind === "address-unreachable" ||
    reachability.kind === "container" ||
    (reachability.kind === "connecting" && reachability.waitingOn === "mate-link")
  );
}

/**
 * A link lost under a shown conversation: this browser opened it, so its Mate's address answered
 * here before, and one that stops is a weak connection far more often than a setting in Platform.
 */
function leavesQuietly(reachability: Reachability): boolean {
  return (
    reachability.kind === "reconnecting" ||
    reachability.kind === "retrying" ||
    reachability.kind === "address-unreachable"
  );
}

/**
 * A deletion this tab saw (`seenDeletion`), in the words every place that ends with it says;
 * `waitsOnName`: whose Continue it waits for, as the member list calls them.
 */
export function deletionNotice(
  seen: SeenDeletion,
  mateName: string,
  waitsOnName?: string,
): RecoveryNotice | null {
  if (seen.kind === "none" || seen.kind === "not-known") return null;
  if (seen.kind === "waiting") {
    const { text } = mateDeletionWaitLine(seen, waitsOnName);
    return { headline: text, secondary: "", text, actions: [], tone: "default" };
  }
  const [headline, secondary] =
    seen.kind === "deleting"
      ? [`${mateName} is being deleted.`, "Its conversations go with it."]
      : [`${mateName}'s project was deleted.`, "This conversation is no longer available."];
  return {
    headline,
    secondary,
    text: `${headline} ${secondary}`,
    actions: seen.kind === "deleting" ? [] : ["go-to-projects"],
    tone: "default",
  };
}

/** What to check when a running Mate's address gives this browser no answer, likeliest first. */
const addressCheckWords = (name: string): string =>
  `${name} is running, so check your connection first. If other sites open, check public access for its Zerops Control Plane service in Platform.`;

/** Web copy and pose follow source evidence. */
export function mateNoticeVoice(
  input: Omit<MateVoiceInput, "heldMs"> & {
    readonly limit?: {
      readonly provider: string;
      readonly detail: string;
      /** The window that refused ("7-day"), when the limit's record names one. */
      readonly window?: string | undefined;
    };
    readonly recovery?: MateRecovery;
    readonly restartLine?: number | undefined;
    readonly lastKnown?: string | undefined;
    readonly offlineSince?: string | undefined;
    readonly timestampFormat?: TimestampFormat;
    /**
     * A lost link, or one not up yet (`settlesQuietly`), over a shown conversation has lasted past
     * `MATE_VOICE_QUIET_MS`: no blip.
     */
    readonly linkHeld?: boolean;
    /** The same, over a shown conversation, has lasted past `MATE_VOICE_SLOW_MS`. */
    readonly linkSlow?: boolean;
    /** HQ's word on the Mate's key, from its own config (`ServerConfig.hqKey`). */
    readonly hqKey?: MateHqKey | undefined;
    /** An automated Mate, which nobody can be handed. */
    readonly automated?: boolean | undefined;
    /** Whether the viewer may operate the Mate's project; undefined while unread. */
    readonly operates?: boolean | undefined;
    /** The deletion this tab saw of it (`deletionNotice`): it outranks what its link says. */
    readonly deletion?: RecoveryNotice | null;
  },
): WebMateVoice {
  const { reachability } = input;
  const name = input.mateName.trim() || "The Mate";
  const decision = mateNoticeDecision(input);
  const { surface } = decision;
  // A banner stands under the conversation, which already shows what the Mate last did and said.
  const lastKnown = surface === "banner" ? undefined : input.lastKnown;
  const say = (
    headline: string,
    secondary: string,
    face: "idle" | "sleep" | "waking" = "sleep",
    actions: Exclude<MateVoice, { surface: "none" }>["actions"] = [],
    processes = false,
  ): SpokenVoice => ({
    surface,
    severity: decision.severity,
    headline,
    secondary,
    text: secondary.length === 0 ? headline : `${headline} ${secondary}`,
    face,
    actions,
    processes,
  });
  if (decision.phase === "limit" && input.limit !== undefined)
    return {
      ...say(
        usageLimitWords(input.limit.provider, undefined, name, input.limit.window),
        input.limit.detail,
      ),
      severity: "attention",
    };
  if (input.deletion != null) {
    const words = input.deletion;
    return {
      ...say(words.headline, words.secondary, "sleep", words.actions),
      severity: "info",
    };
  }
  const { recovery, recoveringRestart } = decision;
  if (recovery !== null)
    return {
      surface,
      text: lastKnown === undefined ? recovery.text : `${recovery.text} ${lastKnown}`,
      headline: recovery.headline,
      ...(recovery.details === undefined ? {} : { details: recovery.details }),
      secondary: [recoveringRestart ? restartLine(name, 0) : recovery.secondary, lastKnown]
        .filter(Boolean)
        .join(" "),
      ...(recoveringRestart
        ? {
            restarting: true as const,
            restartLines: RESTART_LINES.map((line) =>
              [line(name), lastKnown].filter(Boolean).join(" "),
            ),
          }
        : {}),
      severity: decision.severity,
      actions: recovery.actions,
      processes: false,
      face: decision.recovering ? "waking" : "sleep",
    };
  if (decision.phase === "restarting")
    return {
      ...say(`${name} is restarting.`, restartLine(name, input.restartLine ?? 0), "waking"),
      restarting: true,
      restartLines: RESTART_LINES.map((line) => line(name)),
    };
  if (decision.phase === "updating")
    return surface === "banner"
      ? say(`${name} is updating to the new version.`, "Back in a moment.", "waking")
      : say(
          `${name} is updating.`,
          "The conversation will open once the update finishes.",
          "waking",
        );
  if (decision.phase === "access")
    return say(
      `${name} isn't available with your access.`,
      "You can see the project, but can't operate its Mate.",
      "sleep",
      decision.actions,
    );
  if (decision.phase === "hq-key" && input.hqKey !== undefined) {
    const words = hqKeyWords(input.hqKey, name, input.automated);
    return say(words.headline, words.secondary, "idle");
  }
  if (decision.phase === "none") return { surface: "none" };
  if (decision.phase === "opening") {
    // HQ's words where it refused the last attempt to enter the Mate, verbatim, while it tries.
    const refusal = reachabilityRefusalWords(reachability);
    return {
      ...say(`${name} is opening the conversation.`, refusal ?? "Picking up where it left off."),
      opening: true,
      ...(refusal === undefined ? {} : { refusal }),
    };
  }
  if (reachability === null) return { surface: "none" };
  // Over a shown conversation a link not up yet says nothing for a blip, as a lost one does
  // (`linkHeld`): opened after a while away, a Mate whose first probe goes unanswered for a moment
  // never flashes its verbs in the composer.
  if (surface === "banner" && input.linkHeld !== true && settlesQuietly(reachability))
    return { surface: "none" };
  const phrase = reachabilityPhrase(reachability, { ...input, mateName: name });
  const actions = decision.actions;
  // Over a shown conversation a lost link never takes the composer's banner: the conversation
  // stays where it was. A blip says nothing; past it, one line in the Mate's name stands
  // beside that name in the header, and Try now joins it once the link is slow. The
  // conversation already shows what the Mate last said, and the cause waits under Details.
  if (surface === "banner" && leavesQuietly(reachability)) {
    if (input.linkHeld !== true && input.linkSlow !== true) return { surface: "none" };
    const cause =
      reachability.kind === "address-unreachable"
        ? addressCheckWords(name)
        : reachability.kind === "reconnecting"
          ? reachability.unavailableReason
          : undefined;
    return {
      ...say(`Reconnecting to ${name}…`, "", "sleep", input.linkSlow === true ? ["try-now"] : []),
      surface: "header",
      severity: "info",
      ...(cause === undefined ? {} : { details: cause }),
    };
  }
  switch (reachability.kind) {
    case "replaced":
      return say(
        `${name} was redeployed.`,
        "Earlier conversations aren't available here.",
        "sleep",
        actions,
      );
    case "refused-configuration":
      return say(
        `${name} refused the connection settings.`,
        "Check the settings before trying again.",
        "sleep",
        actions,
      );
    case "refused-credential":
      return say(
        `${name} couldn't accept your sign-in.`,
        "Try again to renew the connection.",
        "sleep",
        actions,
      );
    case "refused-role":
      // Only a named Chief's refusal reaches here: any other is the access phase above.
      return say(phrase.text ?? "", "");
    case "gone":
      return say(
        reachability.because === "direct-not-found"
          ? `${name}'s project was deleted.`
          : reachability.because === "direct-forbidden"
            ? `You no longer have access to ${name === "This Mate" ? "this Mate" : name}'s project.`
            : `${name}'s project isn't listed for this account.`,
        reachability.because === "direct-not-found"
          ? "This conversation is no longer available."
          : reachability.because === "direct-forbidden"
            ? "Ask a project owner to restore it."
            : "Zerops has not confirmed whether you still have access.",
        "sleep",
        actions,
      );
    case "update-required":
      return say(
        `${name} needs an update.`,
        `Version ${reachability.actual} is installed; ${reachability.minimum} or newer is required.`,
        "sleep",
        actions,
      );
    case "update-unavailable":
      return say(
        `${name} needs newer Zerops tooling.`,
        "The installed tooling supplies an older Mate than this app supports.",
        "sleep",
        actions,
      );
    case "no-address":
      return say(
        `${name} has no public address.`,
        "Open the project in Platform to check its address.",
        "sleep",
        actions,
      );
    case "address-unreachable":
      return say(phrase.text ?? "", addressCheckWords(name), "sleep", actions);
    case "unanswered":
      if (reachability.sinceMs !== undefined)
        return say(
          accessUncheckedWords(
            reachability.by,
            reachability.sinceMs,
            input.nowMs,
            input.timestampFormat,
          ),
          "This page comes back by itself.",
          "sleep",
          actions,
        );
      return say(
        `${name} can't reach Zerops.`,
        "The connection will resume when Zerops answers.",
        "sleep",
        actions,
      );
    case "not-answering":
      return say(
        mateUnreachableWords(name, input.offlineSince, input.timestampFormat),
        lastKnown ?? "",
        "sleep",
        actions,
      );
    case "reconnecting":
    case "retrying": {
      if (reachability.kind === "reconnecting" && reachability.retryAtMs === undefined) {
        return say(
          mateUnreachableWords(name, input.offlineSince, input.timestampFormat, true),
          lastKnown ?? "The conversation will open when the connection returns.",
          "sleep",
          actions,
        );
      }
      const secondary = [
        phrase.text ?? "The conversation will open when the connection returns.",
        lastKnown,
      ]
        .filter(Boolean)
        .join(" ");
      return say(
        mateUnreachableWords(name, input.offlineSince, input.timestampFormat, true),
        secondary.replaceAll("This Mate", name).replaceAll("this Mate", name),
        "sleep",
        actions,
      );
    }
    case "container": {
      if ("overdue" in reachability.container && reachability.container.overdue) {
        return say(
          `${name} is taking longer to start.`,
          "Check the connection or restart from projects.",
          "sleep",
          actions,
        );
      }
      switch (reachability.container.level) {
        case "creating":
        case "provisioning":
          return say(
            `${name} is getting ready.`,
            "Zerops is preparing the container.",
            "waking",
            actions,
          );
        case "booting":
          return say(
            `${name} is starting.`,
            "Waiting for the container to answer.",
            "waking",
            actions,
          );
        case "inactive":
          switch (serviceStands(reachability.container.status)) {
            case "stopping":
              return say(`${name} is stopping.`, "", "sleep", []);
            case "failed":
              return say(
                `${name}'s container failed.`,
                "Restart it to bring it back.",
                "sleep",
                actions,
              );
            case "gone":
              return say(`${name} is being deleted.`, "", "sleep", []);
            default:
              return say(
                `${name} is stopped.`,
                "Start it to pick up where it left off.",
                "sleep",
                actions,
              );
          }
        case "needs-update":
          return say(
            `${name} needs an update before starting.`,
            "Open projects to restart the container.",
            "sleep",
            actions,
          );
        default:
          return say(
            `${name} isn't ready to start.`,
            phrase.text ?? "Check the container in Platform.",
            "sleep",
            actions,
          );
      }
    }
    case "connecting":
      if (reachability.waitingOn === "mate-link")
        return say(
          `${name} is not connected.`,
          "The conversation opens once it is.",
          "sleep",
          actions,
        );
      return say(
        `${name} is paused while this tab is in the background.`,
        "Return to this tab to continue connecting.",
        "sleep",
      );
    default:
      return say(
        `${name} is taking longer to start.`,
        phrase.text ?? "Waiting for the connection to be verified.",
        "sleep",
        actions,
      );
  }
}
