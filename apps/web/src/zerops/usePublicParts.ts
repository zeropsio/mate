/**
 * Which parts get a public address, as *Put live* holds it while a person sets it: HQ's reading of
 * each part under the person's switches (`publicPartsOf`), kept across a change of answer.
 */
import type { ServicePublic } from "@t3tools/shared/hqRelease";
import { useState } from "react";

import {
  publicAsks,
  publicPartsOf,
  publicSent,
  type PublicEdits,
  type PublicPart,
} from "./publicParts.logic";

export interface PublicPartsRead {
  /** HQ's reading; absent before its answer, and from an HQ that says nothing of it. */
  readonly answered: ReadonlyArray<ServicePublic> | undefined;
  /** HQ still reads several parts: the row's room is held. */
  readonly reading: boolean;
}

export interface PublicPartsState {
  /** The row naming the parts, `parts` absent while HQ reads; none where there is nothing to name. */
  readonly row:
    | {
        readonly parts: ReadonlyArray<PublicPart> | undefined;
        readonly onSwitch: (hostname: string, open: boolean) => void;
      }
    | undefined;
  /** No part gets a public address: nobody outside opens the app. */
  readonly unreached: boolean;
  /** The switches as the press sends them. */
  readonly sent: PublicEdits | undefined;
}

export function usePublicParts(
  { answered, reading }: PublicPartsRead,
  firstEdits: PublicEdits = {},
): PublicPartsState {
  const [edits, setEdits] = useState<PublicEdits>(firstEdits);
  const parts = answered === undefined ? undefined : publicPartsOf(answered, edits);
  const named = answered === undefined ? reading : publicAsks(answered);
  return {
    row: named
      ? {
          parts,
          onSwitch: (hostname, open) => setEdits((now) => ({ ...now, [hostname]: open })),
        }
      : undefined,
    unreached: parts?.every((part) => !part.public) === true,
    sent: parts === undefined ? undefined : publicSent(parts),
  };
}
