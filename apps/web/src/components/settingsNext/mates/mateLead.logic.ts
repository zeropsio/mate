import { listWords } from "@t3tools/shared/listWords";
import {
  operationFailureWords,
  updateHeld,
  type HqOperationStanding,
  type MateProjectChange,
  type MateUpdateState,
  type MateUpdateTargets,
} from "@t3tools/client-runtime/data";
import type { ExecutionEnvironmentUpdate } from "@t3tools/contracts";

import { mateUpdateRunning } from "~/zerops/mateMoments.logic";

/** The Mate's update word, as its release loader and the check answer it; none outside a Zerops project. */
type UpdateWord = ExecutionEnvironmentUpdate | null | undefined;

export type MateLeadLink = "ready" | "waiting" | "stopped" | "away";
/** `update-anyway`: an Update past the organisation's hold. */
type UpdatePress = "check" | "update" | "update-anyway" | "retry-check" | "retry-update";

export interface MateVersionStanding {
  readonly line?: string | undefined;
  readonly tone?: "update" | "failed" | "muted";
  readonly dot?: boolean;
  readonly press?: UpdatePress | undefined;
  /**
   * The conversation whose run the update waits on (`updateHeld`): its line carries Stop it, while
   * Update keeps the row's press, so an update can be ordered for the moment the work ends.
   */
  readonly stops?: string | undefined;
  readonly busy?: boolean;
}

export interface MateVersionRow extends MateVersionStanding {
  readonly title: string;
  readonly disabled?: boolean;
  readonly compact?: boolean | undefined;
}

/** A start or a restart HQ ran failed, by HQ's own words for why. */
export interface MatePowerFailure {
  readonly verb: "start" | "restart";
  readonly reason: string;
}

export function matePowerFailure(
  change: MateProjectChange | undefined,
  restart: HqOperationStanding | undefined,
): MatePowerFailure | undefined {
  if (change?.kind === "mate_start" && change.standing.kind === "failed") {
    return { verb: "start", reason: operationFailureWords(change.standing.failure, "mate_start") };
  }
  if (restart?.kind === "failed") {
    return { verb: "restart", reason: operationFailureWords(restart.failure, "mate_restart") };
  }
  return undefined;
}

/**
 * The Mate's update word as the row reads it: whether its updater runs (a person's press or its
 * own), and what an Update would install — nothing while one already runs.
 */
function updateRead(answer: UpdateWord) {
  const running = mateUpdateRunning(answer);
  return { running, offer: running ? null : offerOf(answer) };
}

/** What an Update would install, if anything; nothing while an update already runs. */
export function mateUpdateOffer(answer: UpdateWord) {
  return updateRead(answer).offer;
}

function offerOf(answer: UpdateWord) {
  // `available` says an Update has something to install; under the release loader that may be zcp
  // alone, with `latest` the installed Mate, which is no Mate version to offer.
  const mate =
    answer?.available === true && answer.latest !== "" && answer.latest !== answer.installed
      ? answer.latest
      : null;
  const zcp = answer?.zcp?.behind === true && answer.zcp.latest !== "" ? answer.zcp.latest : null;
  if (mate === null && zcp === null) return null;
  const name = listWords(
    [mate, zcp === null ? null : `Zerops Control Plane ${zcp}`].filter(
      (version) => version !== null,
    ),
  );
  // Under the release loader a press asks for exactly the components its confirmation names.
  const targets: MateUpdateTargets | undefined =
    answer?.loader === undefined
      ? undefined
      : { ...(mate === null ? {} : { mate }), ...(zcp === null ? {} : { zcp }) };
  return {
    mate,
    targets,
    name: name || "Mate",
    available: name === "" ? "" : `${name} available`,
  };
}

/**
 * The newest finished receipt's failed part in words, if it has one (`loader.requests`, newest
 * last), while the version it failed is still the one offered: a newer offer leaves it behind.
 */
function newestFailedPart(answer: ExecutionEnvironmentUpdate) {
  const receipt = answer.loader?.requests.findLast((request) => request.done);
  const offered = (component: string) => (component === "zcp" ? answer.zcp?.latest : answer.latest);
  // The version a part failed is the one it was going to (`resolved`); its `version` is the one it
  // stayed on.
  const versionOf = (component: string, part: { readonly version?: string | undefined }) =>
    receipt?.resolved[component] ?? part.version;
  const entry = Object.entries(receipt?.outcome ?? {}).find(([component, part]) => {
    const version = versionOf(component, part);
    return (
      part.state === "failed" &&
      (version === undefined || !offered(component) || version === offered(component))
    );
  });
  if (entry === undefined) return undefined;
  const [component, part] = entry;
  const name = component === "zcp" ? "Zerops Control Plane" : "Mate";
  const head = [name, versionOf(component, part)].filter(Boolean).join(" ");
  const why = part.why ?? "";
  // The switch's exit, in the person's words: the loader's own line carries its transport error.
  const stays = `; it still runs ${part.version ?? answer.installed}`;
  if (/refused the exit/u.test(why)) {
    // A loader that reads a broken line first says what it saw then: still serving, or no word.
    if (/server answered \d+|serves on without exiting/u.test(why))
      return `${head}: the Mate was not ready to switch${stays}`;
    if (/still ran/u.test(why)) return `${head}: the Mate did not answer the switch${stays}`;
    return `${head} stopped before it confirmed the switch${stays}`;
  }
  return head + (why ? `: ${why}` : "");
}

/** The loader's words for an organisation's hold (`waiting`, loader discover.go). */
const HOLD_REASON = "held by the organisation";

/**
 * The version the loader judged bad and went back from (`loader.failed`), in words, while no
 * other version is offered in its place: the loader never offers it again, so no press stands
 * beside it. A transient failure is tried again once its backoff ends.
 */
function standingMark(
  answer: ExecutionEnvironmentUpdate,
  offer: { readonly mate: string | null } | null,
) {
  const marks = answer.loader?.failed ?? {};
  const mate = marks["mate"];
  const zcp = marks["zcp"];
  const pick =
    mate !== undefined && (offer === null || offer.mate === mate.version)
      ? { mark: mate, name: mate.version, on: answer.installed }
      : zcp !== undefined &&
          (offer === null || (offer.mate === null && answer.zcp?.latest === zcp.version))
        ? {
            mark: zcp,
            name: `Zerops Control Plane ${zcp.version}`,
            on: answer.zcp?.installed ?? "the one it runs",
          }
        : undefined;
  if (pick === undefined) return undefined;
  return pick.mark.until === undefined
    ? `${pick.name} failed its check; staying on ${pick.on}`
    : `${pick.name} failed; tries again later · staying on ${pick.on}`;
}

/**
 * The update word the version row reads: the connected Mate's own, as its config feed keeps it
 * (each check's answer and its updater's phases among them, and a new boot's first word), else,
 * while it is away, the last word read of it. A word read while it was away never outlives its
 * return: an update it made by itself ends on the page when it is back.
 */
export function mateUpdateAnswer(
  live: { readonly update?: UpdateWord } | null | undefined,
  held: UpdateWord,
): UpdateWord {
  return live == null ? held : live.update;
}

/** The update slot follows the Mate's own availability and the operation receipt. */
export function mateVersionStanding({
  state,
  answer,
  justChecked,
  justUpdated,
}: {
  readonly state: MateUpdateState;
  readonly answer: UpdateWord;
  readonly justChecked: boolean;
  readonly justUpdated: boolean;
}): MateVersionStanding {
  const { running, offer: reportedOffer } = updateRead(answer);
  // The return of the new boot settles the receipt before the release reading can catch up.
  const tookReportedOffer =
    state.phase === "updated" &&
    reportedOffer !== null &&
    reportedOffer.mate === state.to &&
    reportedOffer.targets?.zcp === state.zcp;
  const offer = tookReportedOffer ? null : reportedOffer;
  // Under a hold a person's Update installs anyway: the press says it overrides.
  const press = answer?.loader?.policy === "hold" ? "update-anyway" : "update";
  // The loader waits on the Mate's work: the work it waits on, with Stop it in its line; Update
  // stays the press, so the update can be ordered for the moment the work ends.
  const busy = offer === null || state.phase === "checking" ? undefined : updateHeld(answer);
  const heldStanding: MateVersionStanding | undefined = busy && {
    line: `Not updated: ${busy.words}`,
    tone: "update",
    press,
    stops: busy.conversationId,
  };
  if (state.phase === "failed") {
    if (state.action === "check") {
      return {
        line: `Couldn't check: ${state.message}`,
        tone: "failed",
        dot: true,
        press: "retry-check",
      };
    }
    if (heldStanding !== undefined) return heldStanding;
    return {
      line: [`Update failed: ${state.message}`, offer?.available].filter(Boolean).join(" · "),
      tone: "failed",
      dot: true,
      press: "retry-update",
    };
  }
  // An Update the loader holds back for the Mate's work: what it waits on, and Stop it.
  if (state.phase === "updating")
    return busy === undefined
      ? { line: `Updating to ${state.to}…`, press: "update", busy: true }
      : {
          line: `Update to ${state.to} waits: ${busy.words}`,
          tone: "update",
          press: "update",
          busy: true,
          stops: busy.conversationId,
        };
  // The loader took a new version by itself: no press of the reader's started it, so none
  // stands busy beside it.
  if (running) return { line: "Updating itself…", tone: "update", busy: true };
  if (state.phase === "checking" && (justChecked || offer === null)) {
    return { line: "Checking for updates…", press: "check", busy: true };
  }
  // Under the release loader the row reads its record: a version the loader judged bad and went
  // back from, the newest receipt's failed part, what the next version waits on, an
  // organisation's hold. The hold is read from the policy, so it stays beside any other reason.
  const loader = answer?.loader;
  if (answer != null && loader !== undefined && state.phase !== "checking") {
    const held = loader.policy === "hold";
    const holdWords = held ? " · held by the organisation" : "";
    const mark = standingMark(answer, offer);
    if (mark !== undefined) return { line: mark + holdWords, tone: "failed", dot: true };
    if (offer !== null) {
      const failed = newestFailedPart(answer);
      if (failed !== undefined)
        return {
          line: `Update failed: ${failed}`,
          tone: "failed",
          dot: true,
          press: "retry-update",
        };
      // Waiting on the Mate's own run or question: its words, with Stop it beside Update.
      if (heldStanding !== undefined)
        return { ...heldStanding, line: heldStanding.line + holdWords };
      const waits = loader.waiting.mate ?? loader.waiting.zcp;
      if (waits !== undefined)
        return {
          line: `Not updated: ${waits}${held && !waits.includes(HOLD_REASON) ? holdWords : ""}`,
          tone: "muted",
          press,
        };
      if (held) return { line: `Not updated: ${HOLD_REASON}`, tone: "muted", press };
    }
  }
  if (heldStanding !== undefined) return heldStanding;
  if (offer !== null) {
    return {
      line: offer.available,
      tone: "update",
      press: "update",
      busy: state.phase === "checking",
    };
  }
  return {
    line: justUpdated
      ? "Up to date · just updated"
      : state.phase === "already-current" || (answer != null && answer.latest !== "")
        ? justChecked
          ? "Up to date · just checked"
          : "Up to date"
        : undefined,
    // Under the release loader nothing is checked by hand: its own timer asks, an Update installs.
    press: answer?.loader === undefined ? "check" : undefined,
  };
}

export function mateVersionRow({
  version,
  link,
  standing,
  last,
  failure,
  recoveryReason,
  mayUpdate,
  compact,
}: {
  /** The version its page reads (`matePage`). */
  readonly version?: string | undefined;
  readonly link: MateLeadLink;
  readonly standing: MateVersionStanding;
  readonly last?: MateVersionStanding | undefined;
  readonly failure?: MatePowerFailure | undefined;
  readonly recoveryReason?: string | undefined;
  readonly mayUpdate: boolean;
  readonly compact?: boolean | undefined;
}): MateVersionRow {
  const title = version ? `Mate ${version}` : "Mate";
  if (recoveryReason !== undefined) return { title, line: recoveryReason, tone: "failed" };
  if (compact) return { title, compact };
  const working = standing.busy === true && standing.press !== "check";
  const disabled = (link !== "ready" && !working) || failure !== undefined;
  const visible = disabled ? { line: last?.line, press: last?.press ?? "check" } : standing;
  return {
    ...visible,
    title,
    ...(mayUpdate ? {} : { press: undefined, stops: undefined }),
    ...(disabled && { disabled, tone: "muted" }),
    // The dot stands where the head's word carries none: "● Restart failed" has it, while a
    // failed start leaves the head at "○ Stopped".
    ...(failure &&
      (failure.verb === "start"
        ? { line: `Start failed: ${failure.reason}`, tone: "failed", dot: true }
        : { line: failure.reason, tone: "failed", dot: false })),
  };
}
