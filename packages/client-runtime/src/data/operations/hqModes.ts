import type {
  HqAutomaticSteps,
  HqAutomaticStepsValue,
  HqDraftMode,
  HqDraftModeValue,
  HqNewWorkStart,
  HqNewWorkStartValue,
} from "@t3tools/shared/hqModes";
import type { OperationKind } from "./kind.ts";

interface AppModeTarget {
  readonly orgId: string;
  readonly appId: string;
}

declare module "../model.ts" {
  interface OperationIntents {
    readonly "set-draft-mode": AppModeTarget & { readonly mode: HqDraftModeValue };
    readonly "set-automatic-steps": AppModeTarget & { readonly value: HqAutomaticStepsValue };
    readonly "see-draft-mode-hint": AppModeTarget;
    readonly "set-new-work-start": AppModeTarget & { readonly value: HqNewWorkStartValue };
  }
  interface OperationResults {
    readonly "set-draft-mode": { readonly draftMode: HqDraftMode };
    readonly "set-automatic-steps": { readonly automaticSteps: HqAutomaticSteps };
    readonly "set-new-work-start": { readonly newWorkStart: HqNewWorkStart };
  }
}

// A repeated PUT sets the same value. Only HQ's answer or navigation says it is held.
const setDraftMode: OperationKind<"set-draft-mode"> = {
  kind: "set-draft-mode",
  executor: "hq",
  replayByRequestId: true,
  reflected: (read, intent) => {
    const app = read.fact("hqApp", intent.appId);
    return app.kind === "known" && app.value.draftMode?.value === intent.mode;
  },
};

const setAutomaticSteps: OperationKind<"set-automatic-steps"> = {
  kind: "set-automatic-steps",
  executor: "hq",
  replayByRequestId: true,
  reflected: (read, intent) => {
    const app = read.fact("hqApp", intent.appId);
    return app.kind === "known" && app.value.automaticSteps?.value === intent.value;
  },
};

const seeDraftModeHint: OperationKind<"see-draft-mode-hint"> = {
  kind: "see-draft-mode-hint",
  executor: "hq",
  replayByRequestId: true,
  reflected: (read, intent) => {
    const app = read.fact("hqApp", intent.appId);
    return app.kind === "known" && app.value.draftMode?.hint === false;
  },
};

const setNewWorkStart: OperationKind<"set-new-work-start"> = {
  kind: "set-new-work-start",
  executor: "hq",
  replayByRequestId: true,
  reflected: (read, intent) => {
    const app = read.fact("hqApp", intent.appId);
    return app.kind === "known" && app.value.newWorkStart?.value === intent.value;
  },
};

export const HQ_MODE_WRITE_KINDS = [
  setDraftMode,
  setAutomaticSteps,
  seeDraftModeHint,
  setNewWorkStart,
] as const;

/** The confirmation only authorizes the choice the person was shown. */
export function draftModeWrite(
  target: AppModeTarget,
  row: {
    readonly mode: HqDraftModeValue;
    readonly offered: boolean;
    readonly chosen: boolean;
    readonly lowering: boolean;
  },
  answer?: "confirm" | "cancel",
) {
  if (!row.offered || row.chosen || answer === "cancel" || (row.lowering && answer !== "confirm"))
    return undefined;
  return { kind: "set-draft-mode" as const, ...target, mode: row.mode };
}

/** A hint still reported by navigation names the same account operation on every render. */
export function draftModeHintWrite(target: AppModeTarget, shown: boolean) {
  if (!shown) return undefined;
  return {
    intent: { kind: "see-draft-mode-hint" as const, ...target },
    requestId: `draft-mode-hint/${encodeURIComponent(target.orgId)}/${encodeURIComponent(target.appId)}`,
  };
}
