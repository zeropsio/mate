import type {
  HqDropDeletesBranch,
  HqNewWorkStart,
  HqPreviewsFollowMain,
  HqNewWorkStartValue,
} from "@t3tools/shared/hqModes";
import type { OperationKind } from "./kind.ts";

interface AppModeTarget {
  readonly orgId: string;
  readonly appId: string;
}

declare module "../model.ts" {
  interface OperationIntents {
    readonly "set-new-work-start": AppModeTarget & { readonly value: HqNewWorkStartValue };
    readonly "set-drop-deletes-branch": AppModeTarget & { readonly value: boolean };
    readonly "set-previews-follow-main": AppModeTarget & { readonly value: boolean };
  }
  interface OperationResults {
    readonly "set-new-work-start": { readonly newWorkStart: HqNewWorkStart };
    readonly "set-drop-deletes-branch": { readonly dropDeletesBranch: HqDropDeletesBranch };
    readonly "set-previews-follow-main": { readonly previewsFollowMain: HqPreviewsFollowMain };
  }
}

// A repeated PUT sets the same value. Only HQ's answer or navigation says it is held.
const setNewWorkStart: OperationKind<"set-new-work-start"> = {
  kind: "set-new-work-start",
  executor: "hq",
  replayByRequestId: true,
  reflected: (read, intent) => {
    const app = read.fact("hqApp", intent.appId);
    return app.kind === "known" && app.value.newWorkStart?.value === intent.value;
  },
};

const setDropDeletesBranch: OperationKind<"set-drop-deletes-branch"> = {
  kind: "set-drop-deletes-branch",
  executor: "hq",
  replayByRequestId: true,
  reflected: (read, intent) => {
    const app = read.fact("hqApp", intent.appId);
    return app.kind === "known" && app.value.dropDeletesBranch?.value === intent.value;
  },
};

const setPreviewsFollowMain: OperationKind<"set-previews-follow-main"> = {
  kind: "set-previews-follow-main",
  executor: "hq",
  replayByRequestId: true,
  reflected: (read, intent) => {
    const app = read.fact("hqApp", intent.appId);
    return app.kind === "known" && app.value.previewsFollowMain?.value === intent.value;
  },
};

export const HQ_MODE_WRITE_KINDS = [
  setNewWorkStart,
  setDropDeletesBranch,
  setPreviewsFollowMain,
] as const;
