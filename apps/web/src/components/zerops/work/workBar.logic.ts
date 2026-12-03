import type { AppWorkRow, OperationProgress } from "@t3tools/client-runtime/data";
import {
  changeReviewReceipt,
  WORK_PRESS_WORDS,
  type ApplicationLadder,
  type ChangePlacement,
  type ReviewAction,
  type StandingReader,
  type WorkReleaseSelection,
} from "@t3tools/client-runtime/zerops";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import { RECONNECT_GITHUB } from "@t3tools/client-runtime/zerops/standingTable";
import type { HqChange } from "@t3tools/shared/hqChanges";

import { changeReviewWriteOffers } from "~/zerops/changeReviewOffers";

import { githubConnectLocation } from "../gitMirror.logic";
import { workActivity, type WorkActivity } from "./ActivityLine";
import { workChangeStanding } from "./workActivity.logic";
import { DROP_WORK } from "./workDrop.logic";

type WorkBarTone = "quiet" | "busy" | "failed";

interface WorkBarStanding {
  readonly state: string;
  readonly tone: WorkBarTone;
  readonly activity?: WorkActivity | undefined;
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
  activity,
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
      return { ...offers, state, tone, activity };
  }
}

export type ChangeWrite = Extract<ReviewAction, { readonly write: unknown }>;
export type ChangeBarAction =
  | ChangeWrite
  | WorkRecovery
  | { readonly press: "reconnect"; readonly location: ReturnType<typeof githubConnectLocation> };

export type WorkRecovery = {
  readonly kind: "recover";
  readonly failure: "preview" | "stage" | "task";
};

/** An actionable failure names the first press in every Work bar. */
export function workRecoveryPress(
  failure: string | undefined,
  mateName: string,
): WorkBarPress<WorkRecovery> | undefined {
  if (failure === "check") failure = "preview";
  if (failure !== "preview" && failure !== "stage" && failure !== "task") return undefined;
  return {
    id: "recover",
    action: { kind: "recover", failure },
    label: failure === "task" ? WORK_PRESS_WORDS.retry(mateName) : WORK_PRESS_WORDS.fix(mateName),
  };
}

export interface ChangeWorkBarInput {
  readonly change: HqChange;
  readonly reader: Parameters<typeof workChangeStanding>[1] | StandingReader;
  readonly row?: AppWorkRow | undefined;
  readonly activity?: WorkActivity | undefined;
  readonly release?: WorkReleaseSelection | undefined;
  readonly selectedVersion?: number | undefined;
  readonly placement?:
    | (ChangePlacement & { readonly ladder?: ApplicationLadder | undefined })
    | undefined;
  readonly request?:
    | (Omit<WorkBarRequest, "pressId"> & { readonly action: ChangeWrite })
    | undefined;
  readonly blocked?: boolean | undefined;
  readonly canRecover?: boolean | undefined;
}

function pressId(action: ChangeWrite): string {
  return action.write.kind === "ask-version-merge" ? `ask:${action.write.userId}` : action.press;
}

/** The current change read supplies what the reader may press and how each write is pinned. */
export function changeWorkBar(input: ChangeWorkBarInput) {
  const { change, reader, row, activity, release, selectedVersion, placement, request, blocked } =
    input;
  const look = changeReviewLook(change, selectedVersion);
  const { writes } = changeReviewWriteOffers(change, look, {
    ladder: placement?.ladder,
    mateName: reader.mateName,
    nameOf: reader.person,
  });
  const inlineAsk = writes.some(({ press }) => press === "take-back")
    ? undefined
    : writes.find(({ press }) => press === "ask");
  const standing = workChangeStanding(change, reader, { row, activity, release });
  const recovery = workRecoveryPress(standing.activity?.failure, reader.mateName);
  const bar = workBar<ChangeBarAction>({
    state: standing.words,
    tone: standing.activity?.tone ?? "quiet",
    activity: standing.activity,
    presses: [
      ...(standing.reconnect === true
        ? [
            {
              id: "reconnect",
              label: RECONNECT_GITHUB,
              action: {
                press: "reconnect" as const,
                location: githubConnectLocation(change.appId, change.repo),
              },
            },
          ]
        : []),
      ...(input.canRecover && recovery !== undefined ? [recovery] : []),
      ...writes.map((action) => ({
        ...action,
        label: action.press === "drop" ? `${DROP_WORK}…` : action.label,
        id: pressId(action),
        action,
        inMenu:
          recovery !== undefined ||
          action.press === "drop" ||
          action.press === "rebuild" ||
          action.press === "not-now" ||
          (action.press === "ask" && action !== inlineAsk),
        destructive: action.press === "drop",
      })),
    ],
    request: request === undefined ? undefined : { ...request, pressId: pressId(request.action) },
    blocked,
  });
  if (bar.pending !== "merge" || standing.activity?.tone === "failed") return bar;
  const pendingMerge = workActivity({ busy: ["merging"], failed: [] })!;
  return { ...bar, state: pendingMerge.words, tone: pendingMerge.tone, activity: pendingMerge };
}
