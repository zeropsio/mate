/** Workspace surfaces consume retained owner answers and the read's coverage separately. */
import type { ProjectFileFailure } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { AsyncResult } from "effect/reactivity";
import {
  WORKSPACE_READS,
  workspaceId,
  workspaceLinkKey,
  workspaceScope,
  type WorkspaceRead,
  type WorkspaceTarget,
  type WorkspaceValue,
} from "../families/mateWorkspace.ts";
import type { Projection } from "../store.ts";
import type { Coverage, PublicRead } from "../model.ts";
import { liveOrHeld, type StreamFault, type StreamState } from "../streamMachine.ts";
import { sameValue } from "./equal.ts";

export interface WorkspaceReading<A> {
  readonly fact: PublicRead<A>;
  readonly stream: StreamState;
  readonly result: AsyncResult.AsyncResult<A, StreamFault>;
  readonly coverage: Coverage;
  readonly refused: boolean;
  /**
   * A file read only: the Mate says the path no longer holds the text file read before. Its kept
   * contents are dropped, and nothing typed earlier is written over it.
   */
  readonly gone: boolean;
}
/**
 * The Mate's answers that the path no longer holds the text file read before: gone or renamed,
 * now a folder or a binary, or now leading outside the project. A failed operation (an I/O error,
 * a slow mount) says nothing about the file, and a lost answer is no answer.
 */
const NOT_THE_FILE: ReadonlyArray<ProjectFileFailure> = [
  "not_found",
  "path_not_file",
  "binary_file",
  "resolved_path_outside_root",
];
function fileNoLongerThere(fault: StreamFault | null): boolean {
  return NOT_THE_FILE.some((failure) => fault?.code === `ProjectReadFileError:${failure}`);
}

export function workspaceReading<K extends WorkspaceRead>(
  kind: K,
): Projection<WorkspaceTarget<K>, WorkspaceReading<WorkspaceValue<K>>> {
  return {
    name: WORKSPACE_READS[kind].family,
    keyOf: workspaceId,
    derive: (read, target) => {
      const scope = workspaceScope(kind, target);
      const stream = read.stream(scope);
      const fact = read.fact(WORKSPACE_READS[kind].family, workspaceId(target));
      const expired =
        kind === "assetUrl" &&
        fact.kind === "known" &&
        typeof fact.value === "object" &&
        fact.value !== null &&
        "expired" in fact.value &&
        fact.value.expired === true;
      const value =
        fact.kind === "known" && !expired ? (fact.value as WorkspaceValue<K>) : undefined;
      const waiting =
        ["idle", "connecting", "baselining"].includes(stream.phase) ||
        (kind === "assetUrl" && ["recovering", "reauthenticating", "stale"].includes(stream.phase));
      // A read that failed transiently, or passed its deadline, retries on its own link while the
      // scope waits for it: once the link is down past its grace, its fault is the read's to say.
      const link = read.stream(workspaceLinkKey(scope));
      const linkDown = link.fault !== null && !liveOrHeld(link) && link.patientSince === undefined;
      const fault = stream.fault ?? (stream.phase !== "live" && linkDown ? link.fault : null);
      // Kept contents of a file the Mate says is gone would let an open editor save it back.
      const gone = kind === "file" && fileNoLongerThere(fault);
      const previousSuccess =
        value === undefined || gone ? Option.none() : Option.some(AsyncResult.success(value));
      const result =
        fault !== null
          ? AsyncResult.fail<StreamFault, WorkspaceValue<K>>(fault, {
              previousSuccess,
              waiting,
            })
          : value === undefined
            ? AsyncResult.initial<WorkspaceValue<K>, StreamFault>(waiting)
            : AsyncResult.success<WorkspaceValue<K>, StreamFault>(value, { waiting });
      return {
        fact: fact as PublicRead<WorkspaceValue<K>>,
        stream,
        result,
        coverage: read.coverage(scope),
        refused: stream.phase === "refused",
        gone,
      };
    },
    equals: sameValue,
  };
}
