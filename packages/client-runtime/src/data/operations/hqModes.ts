import type {
  HqDropDeletesBranch,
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
    readonly "set-new-work-start": AppModeTarget & { readonly value: HqNewWorkStartValue };
    readonly "set-drop-deletes-branch": AppModeTarget & { readonly value: boolean };
  }
  interface OperationResults {
    readonly "set-new-work-start": { readonly newWorkStart: HqNewWorkStart };
    readonly "set-drop-deletes-branch": { readonly dropDeletesBranch: HqDropDeletesBranch };
  }
}

// A repeated PUT sets the same value. Only HQ's answer or navigation says it is held.
const setNewWorkStart: OperationKind<"set-new-work-start"> = {
  kind: "set-new-work-start",
  executor: "hq",
  replayByRequestId: true,
  reflected: (read, intent) => {
    const structure = read.fact("hqStructure", intent.appId);
    return structure.kind === "known" && structure.value.newWorkStart?.value === intent.value;
  },
};

const setDropDeletesBranch: OperationKind<"set-drop-deletes-branch"> = {
  kind: "set-drop-deletes-branch",
  executor: "hq",
  replayByRequestId: true,
  reflected: (read, intent) => {
    const structure = read.fact("hqStructure", intent.appId);
    return structure.kind === "known" && structure.value.dropDeletesBranch?.value === intent.value;
  },
};

export const HQ_MODE_WRITE_KINDS = [setNewWorkStart, setDropDeletesBranch] as const;
