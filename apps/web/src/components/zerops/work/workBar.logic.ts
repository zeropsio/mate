import type { AppWorkRow, OperationProgress } from "@t3tools/client-runtime/data";
import {
  changeReviewReceipt,
  type ApplicationLadder,
  type ChangePlacement,
  type StandingReader,
} from "@t3tools/client-runtime/zerops";
import type { ChangeWrite } from "@t3tools/client-runtime/zerops/work/workDrop";
import {
  workStep,
  type WorkStep,
  type WorkStepAction,
} from "@t3tools/client-runtime/zerops/work/workStep";
import type { HqChange } from "@t3tools/shared/hqChanges";

import { githubConnectLocation } from "../gitMirror.logic";
import type { WorkActivity } from "./ActivityLine";
import { workMoment } from "./workTime";

type WorkBarTone = "quiet" | "busy" | "failed";

interface WorkBarStanding {
  readonly state: string;
  readonly explain?: string | undefined;
  readonly tone: WorkBarTone;
  readonly activity?: WorkActivity | undefined;
}

export interface WorkBarPress<Action> {
  readonly id: string;
  readonly action: Action;
  readonly label: string;
  readonly sentence?: string | undefined;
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
  readonly primary?: WorkBarPress<Action> | undefined;
  readonly secondary?: WorkBarPress<Action> | undefined;
  readonly menu?: ReadonlyArray<WorkBarPress<Action>> | undefined;
  /** The caller supplies the current request until its owning read has caught up. */
  readonly request?: WorkBarRequest | undefined;
  readonly blocked?: boolean | undefined;
}

const UNCONFIRMED = "HQ did not confirm the request.";

/** Keep the offered order while showing the receipt of the single request in flight. */
export function workBar<Action>({
  state,
  explain,
  tone,
  activity,
  primary,
  secondary,
  menu = [],
  request,
  blocked: blockedByRead = false,
}: WorkBarInput<Action>): WorkBarModel<Action> {
  const receipt = request === undefined ? undefined : changeReviewReceipt(request.progress);
  const pending =
    receipt?.kind === "pending" || receipt?.kind === "read" ? (request?.pressId ?? null) : null;
  const blocked = blockedByRead || (receipt !== undefined && receipt.kind !== "refused");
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
  const offers = {
    primary: primary === undefined ? undefined : button(primary),
    secondary: secondary === undefined ? undefined : button(secondary),
    menu: menu.map(button),
    pending,
  };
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
      return { ...offers, state, explain, tone, activity };
  }
}

export { type ChangeWrite };
export { workRecoveryPress, type WorkRecovery } from "@t3tools/client-runtime/zerops/work/workStep";

export type ChangeBarAction =
  | Exclude<WorkStepAction, { readonly kind: "reconnect" }>
  | { readonly press: "reconnect"; readonly location: ReturnType<typeof githubConnectLocation> };

export interface ChangeWorkBarInput {
  readonly change: HqChange;
  readonly reader: Pick<StandingReader, "mateName" | "userId" | "person">;
  readonly row?: AppWorkRow | undefined;
  readonly activity?: WorkActivity | undefined;
  readonly selectedVersion?: number | undefined;
  readonly placement?:
    | (ChangePlacement & { readonly ladder?: ApplicationLadder | undefined })
    | undefined;
  readonly request?:
    | (Omit<WorkBarRequest, "pressId"> & { readonly action: ChangeWrite })
    | undefined;
  readonly blocked?: boolean | undefined;
  readonly canRecover?: boolean | undefined;
  readonly step?: WorkStep | undefined;
}

function pressId(action: ChangeWrite): string {
  return action.write.kind === "ask-version-merge" ? `ask:${action.write.userId}` : action.press;
}

/** A Work step supplies the offers. The bar owns the receipt of the person’s current write. */
export function changeWorkBar(input: ChangeWorkBarInput) {
  const { change, reader, row, activity, selectedVersion, placement, request, blocked } = input;
  const step =
    input.step ??
    workStep(
      {
        ...row,
        detail: change,
        selectedVersion,
        acceptedMoment: workMoment(
          row?.acceptedAt ?? row?.ask?.since ?? change.acceptedVersion?.acceptedAt,
        ),
        closedWhen: workMoment(change.closedAt ?? undefined),
      },
      { ladder: placement?.ladder },
      { ...reader, canRecover: input.canRecover },
    );
  const press = (offer: WorkBarPress<WorkStepAction>): WorkBarPress<ChangeBarAction> => ({
    ...offer,
    action:
      "kind" in offer.action && offer.action.kind === "reconnect"
        ? { press: "reconnect", location: githubConnectLocation(change.appId, change.repo) }
        : offer.action,
  });
  return workBar({
    state: step.word,
    explain: step.explain,
    tone: step.tone,
    activity:
      activity === undefined || step.tone === "quiet"
        ? undefined
        : {
            ...activity,
            tone: step.tone,
            words: [step.word, activity.elapsed].filter(Boolean).join(" · "),
          },
    primary: step.primary === undefined ? undefined : press(step.primary),
    secondary: step.secondary === undefined ? undefined : press(step.secondary),
    menu: step.menu.map(press),
    request: request === undefined ? undefined : { ...request, pressId: pressId(request.action) },
    blocked,
  });
}
