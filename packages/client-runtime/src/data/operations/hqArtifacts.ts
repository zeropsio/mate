/**
 * A write to an application's public links (`mate-hq spec/artifacts.md`), which HQ answers at once:
 * a page published at a new link, its files put at its link again, the link made to last 90 days
 * more, or turned off. HQ's answer is the link as it stands, which the list held takes in its place
 * (`makeArtifacts`); a refused or lost write has the list read again, which says what stands. A
 * publish is never sent again by itself: a second one makes a second link.
 *
 * @module data/operations/hqArtifacts
 */
import type { HqArtifact, HqArtifactUpload } from "@t3tools/shared/hqArtifacts";
import type { OperationKind } from "./kind.ts";

/** A write, by what it does to the link. */
export type ArtifactWrite =
  | { readonly kind: "publish"; readonly upload: HqArtifactUpload }
  | { readonly kind: "update"; readonly artifactId: string; readonly upload: HqArtifactUpload }
  | { readonly kind: "extend"; readonly artifactId: string }
  | { readonly kind: "withdraw"; readonly artifactId: string };

declare module "../model.ts" {
  interface OperationIntents {
    readonly "artifact-write": {
      readonly orgId: string;
      readonly appId: string;
      /** What the link is of (`linkSubject`): where its press stands is recorded under it. */
      readonly subject: string;
      readonly write: ArtifactWrite;
    };
  }
  interface OperationResults {
    /** The link as it stands; `null` for one turned off. */
    readonly "artifact-write": { readonly link: HqArtifact | null };
  }
}

/** A write HQ may have taken without an answer, in words. */
export const ARTIFACT_UNRESOLVED =
  "The answer was lost, so this may have gone through. The links show what stands once they are read again.";

export const writeArtifact: OperationKind<"artifact-write"> = {
  kind: "artifact-write",
  executor: "hq",
  reflected: (_read, _intent, receipt) => receipt.outcome.kind === "succeeded",
};
