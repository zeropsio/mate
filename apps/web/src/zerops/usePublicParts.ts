/**
 * Which parts get a public address, as *Put live* holds it while a person sets it: HQ's reading of
 * each part under the person's switches (`publicPartsOf`), kept across a change of answer.
 */
import type { ServicePublic } from "@t3tools/shared/hqRelease";
import { useState } from "react";

import {
  nobodyReaches,
  publicAsks,
  publicPartsOf,
  publicSent,
  type PublicEdits,
  type PublicPart,
} from "./publicParts.logic";

export interface PublicPartsState {
  /** The row naming the parts; none before HQ's answer, and where there is nothing to name. */
  readonly row:
    | {
        readonly parts: ReadonlyArray<PublicPart>;
        readonly onSwitch: (hostname: string, open: boolean) => void;
      }
    | undefined;
  /** No part gets a public address: nobody outside opens the app. `undefined` before HQ's answer. */
  readonly unreached: boolean | undefined;
  /** The switches as the press sends them. */
  readonly sent: PublicEdits | undefined;
}

export function usePublicParts(
  /** HQ's reading; absent before its answer, and from an HQ that says nothing of it. */
  answered: ReadonlyArray<ServicePublic> | undefined,
  firstEdits: PublicEdits = {},
): PublicPartsState {
  const [edits, setEdits] = useState<PublicEdits>(firstEdits);
  const parts = answered === undefined ? undefined : publicPartsOf(answered, edits);
  return {
    row:
      parts !== undefined && answered !== undefined && publicAsks(answered)
        ? {
            parts,
            onSwitch: (hostname, open) => setEdits((now) => ({ ...now, [hostname]: open })),
          }
        : undefined,
    unreached: nobodyReaches(parts),
    sent: parts === undefined ? undefined : publicSent(parts),
  };
}
