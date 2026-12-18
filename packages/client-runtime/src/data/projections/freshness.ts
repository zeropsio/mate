/**
 * How one of the organization's scopes is observed now, as a surface says it: complete,
 * live, catching up, or refused and why. The streams' own word, never the presence of data.
 *
 * @module data/projections/freshness
 */
import type { LinkKey, ScopeKey } from "../model.ts";
import type { ProjectionReads } from "../store.ts";
import { liveOrHeld, type StreamState } from "../streamMachine.ts";
import type { ScopeFreshness, UnavailableReason } from "../../zerops/scopeFreshness.ts";

const CATCHING_UP: ReadonlySet<StreamState["phase"]> = new Set(["recovering", "reauthenticating"]);
/** A connection open: past its handshake, whether or not its source said anything yet. */
const CONNECTED: ReadonlySet<StreamState["phase"]> = new Set(["baselining", "live"]);
/** A scope asked on its connection and not answered yet. */
const WAITING: ReadonlySet<StreamState["phase"]> = new Set(["connecting", "baselining"]);

/** Catching up, or connecting again after a failed attempt (`failures`): a retry under way. */
const retrying = (stream: StreamState): boolean =>
  CATCHING_UP.has(stream.phase) || (stream.phase === "connecting" && stream.failures > 0);

/** The connection a scope is a child of: `zerops:org` of `zerops:org:projects`. */
const linkOf = (scope: ScopeKey): LinkKey => scope.split(":").slice(0, 2).join(":") as LinkKey;

export function scopeFreshness(read: ProjectionReads, scope: ScopeKey): ScopeFreshness {
  const link = read.stream(linkOf(scope));
  const stream = read.stream(scope);
  const refusal = [link, stream].find((candidate) => candidate.phase === "refused");
  // Catching up is the streams' own word — a link retrying or repairing its session, a scope
  // retrying its own failed read, a scope an attempt already registered left stale — whether or
  // not anything was read before; the first connect is not. A retry's own attempt, connecting
  // again after a failure, still catches up: the word holds through every attempt, not off for
  // the moment each one takes.
  const catchingUp =
    retrying(link) || retrying(stream) || (stream.phase === "stale" && stream.generation > 0);
  const live = (liveOrHeld(link) || CONNECTED.has(link.phase)) && liveOrHeld(stream);
  const lost = [link.lostAt, stream.lostAt].filter((at) => at !== undefined);
  return {
    complete: read.coverage(scope) === "complete",
    live,
    reconnecting: refusal === undefined && catchingUp && !live,
    ...(live || lost.length === 0 ? {} : { downSince: Math.min(...lost) }),
    ...(refusal === undefined ? {} : { unavailableReason: refusalReason(refusal) }),
  };
}

/**
 * Whether a scope's source is slow, not gone: its connection is open and the scope still waits for
 * its answer, past the patience a first answer gets (its grace). Nothing is asked again meanwhile.
 */
export function scopeSlow(read: ProjectionReads, scope: ScopeKey): boolean {
  const stream = read.stream(scope);
  return (
    CONNECTED.has(read.phase(linkOf(scope))) &&
    WAITING.has(stream.phase) &&
    stream.held !== true &&
    stream.patientSince === undefined
  );
}

/**
 * Why a refused stream gives nothing: HQ's denial, a session that ended, or anything else. HQ's
 * "reload required" (a web older than it serves) is no sign-in matter: the page's new-version
 * notice says what to do, so it reads as not read.
 */
export function refusalReason(stream: StreamState): UnavailableReason {
  if (stream.fault?.code === "reload_required") return "refused";
  switch (stream.fault?.outcome) {
    case "authoritative-denial":
      return "forbidden";
    case "definitive-refusal":
    case "recoverable-session":
      return "expired-session";
    default:
      return "refused";
  }
}
