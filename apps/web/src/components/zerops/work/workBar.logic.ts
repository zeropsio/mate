import type { OperationProgress } from "@t3tools/client-runtime/data";
import {
  BUILD_PHASE_WORDS,
  changeAcceptedWords,
  changePastActor,
  changeReviewReceipt,
  changeStatus,
  type ApplicationLadder,
  type ChangePlacement,
  type ReleaseStanding,
  type ReviewAction,
  type StandingReader,
} from "@t3tools/client-runtime/zerops";
import { changeReviewLook, type ChangeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import { notMergedReasonWords } from "@t3tools/client-runtime/zerops/standingTable";
import type { HqChange } from "@t3tools/shared/hqChanges";

import { changeReviewWriteOffers } from "~/zerops/changeReviewOffers";

type WorkBarTone = "quiet" | "busy" | "failed";

interface WorkBarStanding {
  readonly state: string;
  readonly tone: WorkBarTone;
}

export interface WorkBarPress<Action> {
  readonly id: string;
  readonly action: Action;
  readonly label: string;
  readonly sentence?: string | undefined;
  readonly inMenu?: boolean;
  readonly destructive?: boolean;
}

export type WorkBarIntent<Action> =
  | { readonly kind: "press"; readonly action: Action }
  | { readonly kind: "retry"; readonly requestId: string };

export interface WorkBarButton<Action> {
  readonly id: string;
  readonly label: string;
  readonly sentence?: string | undefined;
  readonly destructive?: boolean | undefined;
  readonly intent: WorkBarIntent<Action> | null;
}

export interface WorkBarModel<Action> extends WorkBarStanding {
  readonly primary: WorkBarButton<Action> | undefined;
  readonly secondary: WorkBarButton<Action> | undefined;
  readonly menu: ReadonlyArray<WorkBarButton<Action>>;
  readonly pending: string | null;
}

interface WorkBarRequest {
  readonly id: string;
  readonly pressId: string;
  readonly progress: OperationProgress;
}

export interface WorkBarInput<Action> extends WorkBarStanding {
  readonly presses: ReadonlyArray<WorkBarPress<Action>>;
  /** The caller supplies the current request until its owning read has caught up. */
  readonly request?: WorkBarRequest | undefined;
  readonly blocked?: boolean | undefined;
}

const UNCONFIRMED = "HQ did not confirm the request.";

/** Lay out the offered presses and show the receipt of the single request in flight. */
export function workBar<Action>({
  state,
  tone,
  presses,
  request,
  blocked: blockedByRead = false,
}: WorkBarInput<Action>): WorkBarModel<Action> {
  const receipt = request === undefined ? undefined : changeReviewReceipt(request.progress);
  const pending =
    receipt?.kind === "pending" || receipt?.kind === "read" ? (request?.pressId ?? null) : null;
  const blocked = blockedByRead || (receipt !== undefined && receipt.kind !== "refused");
  const inline = presses.filter((press) => !press.inMenu).slice(0, 2);
  const button = ({
    id,
    action,
    label,
    sentence,
    destructive,
  }: WorkBarPress<Action>): WorkBarButton<Action> => {
    if (receipt?.kind === "retry" && request?.pressId === id) {
      return { id, label: "Try again", intent: { kind: "retry", requestId: request.id } };
    }
    return { id, label, sentence, destructive, intent: blocked ? null : { kind: "press", action } };
  };
  const [primary, secondary] = inline.map(button);
  const menu = presses.filter((press) => !inline.includes(press)).map(button);
  const offers = { primary, secondary, menu, pending };
  switch (receipt?.kind) {
    case "refused":
      return {
        ...offers,
        state: receipt.reason ?? "HQ could not complete the request.",
        tone: "failed",
      };
    case "moved":
      return { ...offers, state: "The work changed since you opened it.", tone: "failed" };
    case "retry":
      return { ...offers, state: receipt.reason ?? UNCONFIRMED, tone: "failed" };
    case "unanswered":
      return { ...offers, state: receipt.reason ?? UNCONFIRMED, tone: "quiet" };
    default:
      return { ...offers, state, tone };
  }
}

export type ChangeWrite = Extract<ReviewAction, { readonly write: unknown }>;

export interface ChangeWorkBarInput {
  readonly change: HqChange;
  readonly reader: StandingReader;
  readonly selectedVersion?: number | undefined;
  readonly release?: ReleaseStanding | undefined;
  readonly liveTag?: string | undefined;
  readonly merging?: boolean | undefined;
  readonly placement?:
    | (ChangePlacement & { readonly ladder?: ApplicationLadder | undefined })
    | undefined;
  readonly request?:
    | (Omit<WorkBarRequest, "pressId"> & { readonly action: ChangeWrite })
    | undefined;
  readonly blocked?: boolean | undefined;
}

function pressId(action: ChangeWrite): string {
  return action.write.kind === "ask-version-merge" ? `ask:${action.write.userId}` : action.press;
}

function changeBarStanding(
  { change, reader, placement, release, liveTag }: ChangeWorkBarInput,
  { row, version }: ChangeReviewLook,
): WorkBarStanding {
  const key = row?.phraseKey;
  const refused = key == null ? undefined : notMergedReasonWords(key);
  if (refused !== undefined) return { state: refused, tone: "failed" };

  if (key === "mergeable") {
    if (change.asked !== undefined) {
      const name = changePastActor(change.asked.userId, reader) ?? "a merger";
      return { state: `Asked ${name} to merge`, tone: "quiet" };
    }
    if (version !== undefined) {
      return { state: changeAcceptedWords(version, reader), tone: "quiet" };
    }
  }
  if (key === "dropped-in-mate") {
    const who = change.closedByMate === true ? ` by ${reader.mateName}` : "";
    const when = change.closedAt === null ? "" : ` ${reader.clock(change.closedAt)}`;
    return { state: `Dropped${who}${when} · its code is kept`, tone: "quiet" };
  }

  const status = changeStatus(
    { ...change, release: liveTag === undefined ? release : "live", liveIn: liveTag },
    reader,
    placement,
  );
  if (status.kind === "failed")
    return { state: status.failureLabel ?? status.short, tone: "failed" };
  if (status.phase === "live") {
    return { state: liveTag === undefined ? "Live" : `Live in ${liveTag}`, tone: "quiet" };
  }
  if (status.phase === "merged" && status.kind === "arrived") {
    return { state: status.place === "stage" ? "Merged · on Stage" : "Merged", tone: "quiet" };
  }
  if (status.place === "preview" && (status.kind === "building" || status.kind === "waiting")) {
    const phase = status.build?.kind === "building" ? status.build.step?.phase : undefined;
    const step =
      status.kind === "waiting"
        ? status.short
        : phase === undefined
          ? undefined
          : BUILD_PHASE_WORDS[phase];
    const next = row?.noteKey === "then-merges" ? "then it merges" : undefined;
    return { state: ["Checking", step, next].filter(Boolean).join(" · "), tone: "busy" };
  }

  const short = key == null && status.kind === "open" ? "status unknown" : status.short;
  const busy = status.kind === "building" || key === "merging-claimed" || key === "merging-unknown";
  return {
    state: short.charAt(0).toUpperCase() + short.slice(1),
    tone: key === "not-merged" ? "failed" : busy ? "busy" : "quiet",
  };
}

/** The current change read supplies what the reader may press and how each write is pinned. */
export function changeWorkBar(input: ChangeWorkBarInput) {
  const { change, reader, selectedVersion, placement, request, blocked } = input;
  const look = changeReviewLook(change, selectedVersion);
  const { writes } = changeReviewWriteOffers(change, look, {
    ladder: placement?.ladder,
    mateName: reader.mateName,
    nameOf: reader.person,
  });
  const inlineAsk = writes.some(({ press }) => press === "take-back")
    ? undefined
    : writes.find(({ press }) => press === "ask");
  const bar = workBar({
    ...changeBarStanding(input, look),
    presses: writes.map((action) => ({
      ...action,
      id: pressId(action),
      action,
      inMenu:
        action.press === "drop" ||
        action.press === "rebuild" ||
        action.press === "not-now" ||
        (action.press === "ask" && action !== inlineAsk),
      destructive: action.press === "drop",
    })),
    request: request === undefined ? undefined : { ...request, pressId: pressId(request.action) },
    blocked: blocked || input.merging,
  });
  return input.merging === true || bar.pending === "merge"
    ? { ...bar, state: "Merging", tone: "busy" as const }
    : bar;
}
