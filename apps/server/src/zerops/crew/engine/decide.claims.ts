/**
 * Show on dev: a crewmate's claim on a dev service from request to release, and the read of what the dev server serves.
 *
 * @module crew/engine/decide.claims
 */
import type { Principal } from "@t3tools/contracts";
import { claimTransition, type ClaimEvent } from "../crewMachines.ts";
import { claimAnswerCard, claimReleaseCard, claimStartCard, type ClaimEnding } from "./cards.ts";
import { copyWorkDir } from "../crewShowOnDev.ts";
import type { CrewEffectPayload, CrewEffectValues } from "./command.ts";
import {
  openTaskOf,
  runningRun,
  type ClaimRecord,
  type MemberRecord,
  type PendingEffect,
  seatOf,
} from "./state.ts";
import { wrongState, type Builder, crewAs, dispatchPrincipal } from "./decide.step.ts";
import { sendTurn } from "./decide.turns.ts";

/** How long a Show-on-dev request waits for the person's answer. */
const CLAIM_REQUEST_TIMEOUT_MS = 10 * 60_000;

const moveClaim = (b: Builder, host: string, event: ClaimEvent): boolean => {
  const claim = b.state.claims[host];
  const from = claim?.state ?? "none";
  const moved = claimTransition(from, event);
  if (moved.kind !== "moved") return false;
  if (moved.to === "none") {
    b.emit({ _tag: "ClaimUpdated", host, claim: null });
    b.cancel("claim-timeout", host, "the claim ended");
  } else if (claim !== undefined) {
    b.emit({ _tag: "ClaimUpdated", host, claim: { ...claim, state: moved.to } });
  }
  return true;
};

/**
 * A request ends without its claim turn, and the crewmate that asked hears how, once: its
 * `crew_show_on_dev` promised the answer as a message. The person's own *Show on dev* asks with
 * no reason, and no crewmate waits on it. `as` is whose press ended it; without one the turn goes
 * as its open task's dispatch would.
 */
export const endRequest = (
  b: Builder,
  host: string,
  event: "deny" | "refused" | "timeout",
  ending: ClaimEnding,
  as?: Principal,
): void => {
  const claim = b.state.claims[host];
  if (claim === undefined || !moveClaim(b, host, event)) return;
  // Nobody answered it: the crewmate's record says so, as the person's devices cannot tell it
  // from an answer given elsewhere.
  if (event === "timeout" && b.state.members[claim.handle] !== undefined) {
    b.emit({
      _tag: "CrewmateUpdated",
      handle: claim.handle,
      set: { claimLapsed: { host, at: b.now } },
    });
  }
  if (claim.reason === null) return;
  const member = b.state.members[claim.handle];
  if (member === undefined) return;
  const open = openTaskOf(b.state, member.handle);
  const turnAs =
    as ?? (open === undefined ? { kind: "engine" as const } : dispatchPrincipal(b.state, open));
  sendTurn(b, member, claimAnswerCard(host, ending), turnAs, "answer", null);
};

export const requestClaim = (b: Builder, member: MemberRecord, reason: string | null): void => {
  const host = member.host!;
  const claim = b.state.claims[host];
  if (claim !== undefined && claim.state !== "none") {
    if (claim.handle === member.handle && claim.state === "requested") return;
    throw wrongState(`${host} already shows @${claim.handle}'s work or is asked for`);
  }
  if ((member.claimLapsed ?? null) !== null || (member.showFailure ?? null) !== null) {
    b.emit({
      _tag: "CrewmateUpdated",
      handle: member.handle,
      set: { claimLapsed: null, showFailure: null },
    });
  }
  b.emit({
    _tag: "ClaimUpdated",
    host,
    claim: {
      state: "requested",
      handle: member.handle,
      requestedAt: b.now,
      requestId: b.envelope.commandId,
      reason,
      grantWaiting: false,
      devServer: null,
      workDir: null,
      grantedBy: null,
    },
  });
  b.arm("claim-timeout", host, b.now + CLAIM_REQUEST_TIMEOUT_MS, b.envelope.principal);
};

/**
 * *Allow*: the dev server's shape is read first; the claim turn goes when its crewmate is free.
 * The request is answered, so its wait for an answer ends: what it then shows stays until the
 * crewmate reports or the person takes dev back, however long either takes.
 */
export const grantClaim = (b: Builder, host: string, as: Principal, requestId?: string): void => {
  const claim = b.state.claims[host];
  if (claim?.state !== "requested" || (requestId !== undefined && requestId !== claim.requestId))
    throw wrongState(`that preview request on ${host} has ended`);
  if (claim.grantWaiting) return;
  b.emit({
    _tag: "ClaimUpdated",
    host,
    claim: { ...claim, grantedBy: as, grantWaiting: true, refusal: undefined },
  });
  b.cancel("claim-timeout", host, "the request was answered");
  readClaim(b, host, claim, "grant");
};

type ClaimRead = Extract<CrewEffectPayload, { kind: "crew.claim.read" }>;

export const readClaim = (
  b: Builder,
  host: string,
  claim: ClaimRecord,
  purpose: ClaimRead["purpose"],
) =>
  b.effect(
    {
      kind: "crew.claim.read",
      host,
      handle: claim.handle,
      purpose,
      ...(claim.requestId === undefined ? {} : { requestId: claim.requestId }),
    },
    host,
    { host, handle: claim.handle },
  );

export const releaseClaim = (
  b: Builder,
  host: string,
  as: Principal,
  event: "press" | "report",
): void => {
  const claim = b.state.claims[host];
  if (claim === undefined || !moveClaim(b, host, event)) {
    if (event === "press") throw wrongState(`${host} shows your tree`);
    return;
  }
  const member = b.state.members[claim.handle];
  if (member === undefined || claim.devServer === null) return;
  sendTurn(
    b,
    member,
    claimReleaseCard(host, seatOf(b.state, member.handle), claim.devServer),
    as,
    "claim-release",
    null,
  );
};

/** A free crewmate's allowed claim turn goes out; a running run's dev grant allows a request. */
export const claimTurn = (b: Builder, member: MemberRecord): boolean => {
  if (member.host === null) return false;
  const claim = b.state.claims[member.host];
  if (claim === undefined || claim.handle !== member.handle) return false;
  if (claim.state === "requested" && claim.grantWaiting && claim.devServer !== null) {
    moveClaim(b, member.host, "grant");
    b.emit({
      _tag: "ClaimUpdated",
      host: member.host,
      claim: { ...b.state.claims[member.host]!, grantWaiting: false },
    });
    sendTurn(
      b,
      member,
      claimStartCard(
        member.host,
        seatOf(b.state, member.handle),
        claim.devServer,
        claim.workDir ?? copyWorkDir(seatOf(b.state, member.handle), claim.devServer),
      ),
      claim.grantedBy ?? b.envelope.principal,
      "claim-start",
      null,
    );
    return true;
  }
  const run = runningRun(b.state);
  if (
    claim.state === "requested" &&
    claim.grantedBy === null &&
    claim.refusal === undefined &&
    run !== undefined &&
    run.options.devGrant
  ) {
    grantClaim(b, member.host, crewAs(run.startedBy));
    return true;
  }
  return false;
};

const claimForRead = (b: Builder, pending: PendingEffect) => {
  const { host, handle, purpose, requestId } = pending.payload as ClaimRead;
  const claim = b.state.claims[host];
  if (claim === undefined || claim.handle !== handle || claim.requestId !== requestId)
    return undefined;
  return { host, claim, purpose };
};

/**
 * The grant's read found nothing to show the copy on. The person who allowed it sees why beside
 * the request, with the way to set the dev server up; a request the run's dev grant allowed
 * (`crewAs`) has nobody there to set it up, so it ends at once and its crewmate hears why.
 */
const refuseGrant = (
  b: Builder,
  host: string,
  claim: ClaimRecord,
  refusal: NonNullable<ClaimRecord["refusal"]>,
) => {
  if (claim.grantedBy?.kind === "crew") {
    const ending: ClaimEnding = refusal === "missing-server" ? "no-server" : "unreadable";
    endRequest(b, host, "refused", ending, claim.grantedBy);
    return;
  }
  b.emit({
    _tag: "ClaimUpdated",
    host,
    claim: { ...claim, grantWaiting: false, grantedBy: null, refusal },
  });
  // The person's answer could not be acted on: the request waits for theirs again.
  b.arm("claim-timeout", host, b.now + CLAIM_REQUEST_TIMEOUT_MS, { kind: "engine" });
};

/**
 * A claim turn ended: dev serves the copy, or it did not start there. Then the crewmate keeps why
 * (`showFailure`, until its next ask), and its release turn says it, so neither it nor the person
 * takes the copy for served.
 */
const finishStart = (
  b: Builder,
  host: string,
  claim: ClaimRecord,
  servesLane: boolean,
  reason: string,
) => {
  if (!moveClaim(b, host, servesLane ? "serves-lane" : "serves-other") || servesLane) return;
  const member = b.state.members[claim.handle];
  if (member === undefined || claim.devServer === null) return;
  b.emit({
    _tag: "CrewmateUpdated",
    handle: member.handle,
    set: { showFailure: { host, reason } },
  });
  sendTurn(
    b,
    member,
    claimReleaseCard(host, seatOf(b.state, member.handle), claim.devServer, reason),
    claim.grantedBy ?? { kind: "engine" },
    "claim-release",
    null,
  );
};

export const claimReadFailed = (b: Builder, pending: PendingEffect): void => {
  const current = claimForRead(b, pending);
  if (current === undefined) return;
  const { host, claim, purpose } = current;
  switch (purpose) {
    case "grant":
      if (claim.state === "requested") refuseGrant(b, host, claim, "unreadable");
      return;
    case "after-start":
      if (claim.state === "starting")
        finishStart(b, host, claim, false, `what ${host} serves couldn't be read`);
      return;
    case "after-release":
      if (moveClaim(b, host, "turn-failed"))
        b.emit({
          _tag: "ErrorNoted",
          text: `Couldn't confirm what ${host} serves. Ask your Mate to check its dev server.`,
          about: `host:${host}`,
        });
  }
};

export const claimRead = (
  b: Builder,
  pending: PendingEffect,
  read: CrewEffectValues["crew.claim.read"],
): void => {
  const current = claimForRead(b, pending);
  if (current === undefined) return;
  const { host, claim, purpose } = current;
  b.emit({ _tag: "HostUpdated", host, set: { served: read.served } });
  switch (purpose) {
    case "grant": {
      if (claim.state !== "requested") return;
      if (read.devServer === null) {
        refuseGrant(b, host, claim, "missing-server");
        return;
      }
      b.emit({
        _tag: "ClaimUpdated",
        host,
        claim: { ...claim, devServer: read.devServer, workDir: read.workDir, grantWaiting: true },
      });
      return;
    }
    case "after-start":
      if (claim.state === "starting")
        finishStart(
          b,
          host,
          claim,
          read.served.by === "crewmate" && read.served.handle === claim.handle,
          read.shows[claim.handle] ??
            (read.served.by === "tree"
              ? `${host} still serves your tree`
              : `${host} serves something else`),
        );
      return;
    case "after-release":
      moveClaim(b, host, read.served.by === "tree" ? "serves-tree" : "turn-failed");
      return;
  }
};
