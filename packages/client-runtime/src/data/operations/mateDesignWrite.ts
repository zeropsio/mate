/**
 * A hand edit of a design's files. The Mate keeps no request ids, so a lost answer is told by the
 * design's own files as its stream shows them (`designWriteShown`), never by sending it again.
 */
import type {
  DesignFileEdit,
  DesignStamp,
  DesignWriteInput,
  DesignWriteResult,
} from "@t3tools/contracts";
import type { DesignText } from "@t3tools/shared/design/model";
import { mateDesignId, type MateDesignValue } from "../families/mateDesign.ts";
import type { OperationKind } from "./kind.ts";

declare module "../model.ts" {
  interface OperationIntents {
    readonly "mate-design-write": {
      readonly environmentId: string;
      readonly input: DesignWriteInput;
    };
  }
  interface OperationResults {
    readonly "mate-design-write": DesignWriteResult;
  }
}

/** What a write answers its canvas: the files as they stand after it, or why it could not. */
export type MateDesignWriteAnswer =
  | {
      readonly kind: "written";
      readonly files: ReadonlyArray<DesignText>;
      /** The steps of the write the Mate holds now (`DesignWriteResult.took`). */
      readonly took: ReadonlyArray<DesignStamp>;
      /** The Mate's state `files` were read at: older than a change already held, they are not news. */
      readonly version: number;
    }
  /** Somebody wrote first; `files` stand now. The canvas makes its edit again on them. */
  | {
      readonly kind: "conflict";
      readonly files: ReadonlyArray<DesignText>;
      readonly removed: ReadonlyArray<string>;
      readonly version: number;
    }
  /**
   * Nothing was written. `again`: nobody refused it, the Mate could not be reached (not sent, or
   * its answer lost), so the same edits may be sent once it is back.
   */
  | { readonly kind: "failed"; readonly message: string; readonly again?: true };

/**
 * What the design's files say of a write whose answer never came: written once every edited file
 * stands as the edit made it; a conflict once one of them stands as neither its base nor the edit;
 * `null` while each still stands at its base, which says nothing yet.
 */
export function designWriteShown(
  design: MateDesignValue | undefined,
  edits: ReadonlyArray<DesignFileEdit>,
): MateDesignWriteAnswer | null {
  if (design?.kind !== "files") return null;
  let written = true;
  let moved = false;
  for (const edit of edits) {
    const now = design.files.get(edit.file);
    const asEdited = edit.text === null ? now === undefined : now?.text === edit.text;
    if (asEdited) continue;
    written = false;
    if ((now?.revision ?? null) !== edit.base) moved = true;
  }
  const standing = edits.flatMap((edit) => {
    const now = design.files.get(edit.file);
    return now === undefined ? [] : [now];
  });
  // Read from the design as it is held: as new as anything held of those files.
  const version = Math.max(0, ...edits.map((edit) => design.versions.get(edit.file) ?? 0));
  if (written) return { kind: "written", files: standing, took: [], version };
  if (!moved) return null;
  return {
    kind: "conflict",
    files: standing,
    removed: edits.flatMap((edit) => (design.files.has(edit.file) ? [] : [edit.file])),
    version,
  };
}

export const mateDesignWrite: OperationKind<"mate-design-write"> = {
  kind: "mate-design-write",
  executor: "mate",
  reflected: (read, intent) => {
    const fact = read.fact(
      "mateDesign",
      mateDesignId({ environmentId: intent.environmentId, path: intent.input.path }),
    );
    return (
      fact.kind === "known" && designWriteShown(fact.value, intent.input.edits)?.kind === "written"
    );
  },
  settledBy: (read, intent, receipt) => {
    const result =
      receipt.acceptance.kind === "accepted"
        ? (receipt.acceptance.result as DesignWriteResult | undefined)
        : undefined;
    if (result?._tag === "conflict") return { kind: "failed", reason: "Somebody wrote first." };
    return mateDesignWrite.reflected(read, intent, receipt) ? { kind: "succeeded" } : null;
  },
};
