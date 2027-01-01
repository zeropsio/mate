import type { ThreadId } from "@t3tools/contracts";
import type { MatePresence } from "@t3tools/shared/hqMates";
import type { HqMateParts } from "@t3tools/shared/hqStream";
import {
  CANNOT_CONNECT,
  KEY_REFUSED,
  mateKeyRefusedLine,
  REFUSED_AUTOMATED_MATE,
  REPLACE_AUTOMATED_MATE,
  RESTORE_AUTOMATED_ACCESS,
  RESTORE_PROJECT_ACCESS,
} from "../../../zerops/candidates.ts";
import type { HqOperation } from "../../../zerops/hq/client.ts";
import { operationFailureWords } from "../../../zerops/hq/operationFailure.ts";
import { mateNoAgentSignedIn, type MateSignInStanding } from "../../../zerops/mateSignIn.ts";
import { MATE_MOVED_AWAY_LINE, MOVED_AWAY } from "../../../zerops/movedAway.ts";
import type { RunWord } from "../../../zerops/platformStatus.ts";
import { needsSignIn, SIGN_IN_WORDS } from "../../../zerops/signInWords.ts";
import { birthPresentation, birthStopped, type SharedBirth } from "../birthProgress.ts";
import { operationOpen } from "../placeOperations.ts";
import {
  mateStoppedLine,
  mateStoppedReason,
  type MateChip,
  type MateStoppedRun,
} from "./mateStatus.ts";
import type { MateStoppedBy } from "./mateStoppedBy.ts";

export type MateConversationInput = {
  readonly known: boolean;
  readonly signIn: MateSignInStanding;
  readonly asks: ReadonlyArray<{
    readonly threadId: ThreadId;
    readonly requestId: string | null;
    readonly kind: "approval" | "input" | "planReady";
    readonly forViewer: boolean | null;
    readonly who: string | null;
    readonly line: string | null;
  }>;
  readonly asksComplete: boolean;
  /** Any of its conversations works; the line is its main one's. */
  readonly working: { readonly line: string | null } | null;
  readonly main: {
    readonly threadId: ThreadId;
    readonly pause: { readonly until: string | null; readonly line: string } | null;
    readonly failedRun: MateStoppedRun | null;
  } | null;
};

type Act = Exclude<HqMateParts["act"], undefined>;
type Link = HqMateParts["link"];
type Action =
  | "open"
  | "start"
  | "stop"
  | "restart"
  | "update"
  | "set-up"
  | "delete"
  | "hand-over"
  | "sign-in"
  | "answer"
  | "try-again"
  | "continue"
  | "end"
  | "agent-settings";
type Word =
  | NonNullable<Act>
  | "moved_away"
  | "stopped"
  | "computer_failed"
  | "key_refused"
  | "updating"
  | "not_answering"
  | "needs_update"
  | "signing_in"
  | "signed_out"
  | "needs_you"
  | "waits_on"
  | "paused"
  | "work_stopped"
  | "working"
  | "free"
  | "unknown";
type Turn =
  | "hq"
  | "maker"
  | "owner"
  | "worker"
  | "admin"
  | "zerops"
  | "loader"
  | "server"
  | "updater"
  | "signer"
  | "viewer"
  | "recipient"
  | "clock"
  | "mate"
  | "nobody"
  | "unknown";

interface HqFacts {
  readonly operation?: HqOperation | undefined;
  readonly birth?: SharedBirth | undefined;
  readonly keyRefused?: boolean | undefined;
}

export interface MateStandsInput extends HqFacts {
  /** Its key lost the project: access given back brings it up, as a hand-over does. */
  readonly keyWithoutProject?: true | undefined;
  readonly name: string;
  readonly act: Act;
  readonly link: Link;
  readonly current: boolean;
  readonly computer: RunWord | "missing";
  readonly fresh: boolean;
  readonly allowed: readonly Action[];
  readonly conversation: MateConversationInput;
  readonly failedUpdate?: string | true | undefined;
  readonly automated?: boolean | undefined;
  readonly version?: string | undefined;
  readonly stoppedBy?: MateStoppedBy | undefined;
  readonly elapsed?: string | undefined;
  readonly actor?: string | undefined;
}

type Ask = MateConversationInput["asks"][number];
declare const standing: unique symbol;
export interface MateStanding {
  readonly [standing]: Word;
  readonly word: Word;
  readonly label: string;
  readonly line: string | null;
  readonly tone: MateChip["tone"];
  readonly motion: boolean;
  readonly turn: Turn;
  readonly actions: readonly Action[];
  readonly ask: Ask | undefined;
  readonly failedRun: MateStoppedRun | null;
  readonly beside: Pick<
    MateStandsInput,
    "actor" | "automated" | "operation" | "birth" | "failedUpdate" | "keyRefused" | "stoppedBy"
  > & { readonly noAgent?: boolean };
}

export function olderHq({
  state,
  presence,
  birth,
  operation,
  keyRefused,
}: HqFacts & {
  readonly state?: string | undefined;
  readonly presence?: MatePresence | undefined;
}): { act: Act; link: Link } {
  const kind = operationOpen(operation) ? operation?.kind : undefined;
  const act = (): Act => {
    if (kind === "mate_deletion" || kind === "app_deletion" || birth?.deletion)
      return "being_deleted";
    if (birth) return birthStopped(birth.state) ? "making_stopped" : "being_made";
    if (state === "being_born") return "being_made";
    if (kind === "mate_stop") return "stopping";
    if (state === "no_container") return "no_computer";
    if (state === "handing_over" || kind === "mate_handover") return "handing_over";
    if (kind === "mate_start") return "starting";
    if (kind === "mate_restart") return "restarting";
    return null;
  };
  const link = (): Link => {
    if (state === "elsewhere") return "elsewhere";
    if (presence?.restarting) return presence.restartFor === "update" ? "update" : "restart";
    if (presence?.online || (presence === undefined && state === "online")) return "up";
    if (keyRefused || state === "key_refused") return "key_refused";
    if (state === "starting") return "never";
    if (presence || state === "offline") return "down";
    return undefined;
  };
  return { act: act(), link: link() };
}

const normal = ["open", "stop", "restart", "update"] as const;
/** A computer that runs or comes up. */
const RUNS: ReadonlySet<MateStandsInput["computer"]> = new Set(["running", "starting"]);
const power = new Set<Action>(["start", "stop", "restart", "update"]);

export function mateStands(input: MateStandsInput): MateStanding {
  const { act, link, computer, current, fresh, name, operation, birth, stoppedBy } = input;
  const { known, signIn, asks, asksComplete, working, main } = input.conversation;
  const held = operationOpen(operation);
  const keyRefused =
    !input.keyWithoutProject && (link === "key_refused" || input.keyRefused === true);
  const beside = {
    actor: input.actor,
    operation,
    birth,
    stoppedBy,
    keyRefused,
    automated: input.automated,
    noAgent: mateNoAgentSignedIn(signIn),
    failedUpdate: input.failedUpdate,
  };
  function show(
    word: Word,
    label: string,
    line: string | null,
    tone: MateStanding["tone"],
    motion: boolean,
    turn: Turn,
    offers: readonly Action[] = [],
    ask?: Ask,
  ): MateStanding {
    const actions: readonly Action[] = offers.filter(
      (action) => !(held && power.has(action)) && input.allowed.includes(action),
    );
    return {
      word,
      label,
      line,
      tone,
      motion,
      turn,
      actions,
      ask,
      failedRun: main?.failedRun ?? null,
      beside,
    } as MateStanding;
  }
  const live = (link === "up" || link === "needs_update") && (current || !fresh);
  // The reader's own fresh listing of a computer outranks HQ's last word that it is gone.
  const missing =
    !live && (computer === "missing" || (act === "no_computer" && !(fresh && RUNS.has(computer))));
  const waiting = operation?.continueBy !== undefined && operation.failure !== undefined;
  const reason = waiting ? operationFailureWords(operation.failure, operation.kind) : undefined;
  const presses = waiting
    ? (["continue", "end"] as const).filter((action) => operation.offers?.includes(action))
    : [];
  const turn = waiting ? "maker" : "hq";
  if (act === "being_deleted")
    return show(act, "Being deleted…", reason ?? `${name} is being deleted.`, "info", true, turn);
  if (link === "elsewhere")
    return show("moved_away", MOVED_AWAY, MATE_MOVED_AWAY_LINE, "neutral", false, "admin", [
      "delete",
    ]);
  if (act === "being_made" || act === "making_stopped") {
    const line = birth ? birthPresentation(birth).line : null;
    return act === "being_made"
      ? show(act, "Being made…", line, "info", true, "hq")
      : show(
          act,
          "Setup stopped",
          line,
          "danger",
          false,
          "maker",
          birth
            ? [
                ...birth.offers,
                ...(birth.deletes === "birth" || birth.deletes === "project"
                  ? ["delete" as const]
                  : []),
              ]
            : [],
        );
  }
  if (act === "stopping")
    return show(
      act,
      "Stopping…",
      reason ?? (input.actor ? `${input.actor} is stopping ${name}.` : `${name} is stopping.`),
      "neutral",
      !waiting,
      turn,
      presses,
    );
  if (missing)
    return show(
      "no_computer",
      "No computer",
      link === "never"
        ? `${name} has no computer yet.`
        : link === undefined
          ? `${name} has no computer.`
          : "Its computer was deleted in Zerops.",
      "neutral",
      false,
      "owner",
      ["set-up", "delete"],
    );
  if (act === "handing_over")
    return show(
      act,
      "Handing over…",
      reason ?? `${name} is being handed over.`,
      "info",
      true,
      waiting ? "admin" : "hq",
    );
  const starting = `${name} is starting.`;
  const restarting = `${name} is restarting.`;
  if (act === "starting")
    return show(act, "Starting…", reason ?? starting, "neutral", !waiting, turn, presses);
  if (act === "restarting")
    return show(act, "Restarting…", reason ?? restarting, "info", !waiting, turn, presses);
  const withoutProject = `${mateKeyRefusedLine(undefined, true)} ${input.automated ? RESTORE_AUTOMATED_ACCESS : RESTORE_PROJECT_ACCESS}`;
  if (!live) {
    if (computer === "stopped") {
      const by = stoppedBy ? `Stopped by ${stoppedBy.by}, ${stoppedBy.at}.` : "Stopped.";
      return show(
        "stopped",
        "Stopped",
        keyRefused
          ? input.automated
            ? `${by} ${KEY_REFUSED}. Start it to try again. If it still can't connect, ${REPLACE_AUTOMATED_MATE}`
            : `${by} Hand it over before starting it. ${KEY_REFUSED}.`
          : input.keyWithoutProject
            ? `${by} ${withoutProject}`
            : `${by} Start it and it goes on.`,
        "neutral",
        false,
        "worker",
        keyRefused && !input.automated ? [] : ["start"],
      );
    }
    if (computer === "stopping")
      return show(
        "stopping",
        "Stopping…",
        `${name} is being stopped in Zerops.`,
        "neutral",
        true,
        "zerops",
      );
    if (computer === "starting")
      return show("starting", "Starting…", starting, "neutral", true, "zerops");
    if (computer === "failed")
      return show(
        "computer_failed",
        "Computer failed",
        "Zerops could not run its computer. Restart it.",
        "danger",
        false,
        "worker",
        ["restart", "stop"],
      );
  }
  if (link === "key_refused")
    return show(
      link,
      CANNOT_CONNECT,
      keyRefused
        ? input.automated
          ? `${KEY_REFUSED}. ${REFUSED_AUTOMATED_MATE}`
          : `${KEY_REFUSED}. It connects again once an Owner or Admin hands it over.`
        : withoutProject,
      "danger",
      false,
      "admin",
      input.automated ? ["stop"] : ["hand-over", "stop"],
    );
  if (link === "update")
    return show(
      "updating",
      "Updating…",
      `${name} takes a new version and comes back by itself.`,
      "info",
      true,
      "loader",
    );
  if (link === "restart")
    return show("restarting", "Restarting…", restarting, "info", true, "server");
  if (link === "down" || link === "never") {
    const time = input.elapsed ? ` for ${input.elapsed}` : "";
    const line =
      link === "never"
        ? `${name} has not connected yet.`
        : `HQ has not heard from ${name}${time}.${computer === "running" ? " Its computer runs." : ""}`;
    return show("not_answering", "Not answering", line, "warning", false, "worker", [
      "restart",
      "stop",
    ]);
  }
  if (link === "needs_update")
    return show(
      link,
      "Needs an update",
      `${name} runs ${input.version ?? "a version"}, too old for what HQ sends it.`,
      "warning",
      false,
      "updater",
      ["update", "restart", "stop"],
    );
  const unknown = () => show("unknown", "Reading", null, "neutral", false, "unknown");
  if (link !== "up") return unknown();
  if (signIn.kind === "signing-in")
    return show(
      "signing_in",
      "Signing in…",
      SIGN_IN_WORDS.signingIn,
      "info",
      true,
      "signer",
      normal,
    );
  if (signIn.kind === "needs-sign-in")
    return show(
      "signed_out",
      SIGN_IN_WORDS.needs,
      `${needsSignIn(name)}.`,
      "warning",
      false,
      "owner",
      signIn.canSignIn ? ["sign-in", ...normal] : normal,
    );
  const ask = asks.find((item) => item.forViewer) ?? asks[0];
  if (ask?.forViewer)
    return show(
      "needs_you",
      "Needs you",
      ask.line,
      "warning",
      false,
      "viewer",
      ["answer", ...normal],
      ask,
    );
  if (ask)
    return show(
      "waits_on",
      ask.who ? `Waits on ${ask.who}` : "Waiting for an answer",
      ask.line,
      "neutral",
      false,
      "recipient",
      normal,
      ask,
    );
  if (main?.pause)
    return show(
      "paused",
      main.pause.until ? `Paused until ${main.pause.until}` : "Paused",
      main.pause.line,
      "warning",
      true,
      "clock",
      normal,
    );
  if (main?.failedRun) {
    const stopped = mateStoppedReason(main.failedRun, name);
    const repair =
      stopped.kind !== "work-stopped"
        ? "agent-settings"
        : main.failedRun.interruption
          ? "continue"
          : "try-again";
    return show(
      "work_stopped",
      "Work stopped",
      mateStoppedLine(main.failedRun, name),
      "danger",
      false,
      "owner",
      [repair, ...normal],
    );
  }
  if (working) return show("working", "Working", working.line, "info", true, "mate", normal);
  return known && asksComplete
    ? show("free", "Running", null, "success", false, "nobody", normal)
    : unknown();
}
