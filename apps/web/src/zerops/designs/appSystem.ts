/**
 * The app's own theme as the way in to a new design reads it, before any design stands: the
 * likeliest stylesheet of the conversation's code and its text. What "Your app's design system"
 * draws its card from, and what its first write brings in.
 */
import { themeCandidates } from "@t3tools/shared/design/tokens";
import type { EnvironmentId } from "@t3tools/contracts";
import { useEffect, useState } from "react";

import { useAppCode } from "./useDesign";

export type AppSystemOffer =
  /** The app's files are being read: the card stands, its picture not drawn yet. */
  | { readonly kind: "reading" }
  /** The app's stylesheet, whole. */
  | { readonly kind: "found"; readonly file: string; readonly css: string }
  /** The app states no theme a file holds: the Mate reads its look into the system's theme. */
  | { readonly kind: "none" }
  /** Its stylesheets stand but none of them could be read: the Mate reads the look instead. */
  | { readonly kind: "failed" };

/** `shown`: read only while the way in is on the screen. Null where the conversation has no app. */
export function useAppSystemOffer(
  environmentId: EnvironmentId,
  codeFolder: string | null,
  shown: boolean,
): AppSystemOffer | null {
  const { appFiles, appFile } = useAppCode(environmentId, null, codeFolder);
  const [offer, setOffer] = useState<AppSystemOffer>({ kind: "reading" });
  const reads = shown && codeFolder !== null;
  useEffect(() => {
    if (!reads) return;
    let current = true;
    void (async () => {
      // The likeliest stylesheets in turn: one that cannot be read gives way to the next.
      const files = await appFiles("css").then(themeCandidates, () => null);
      let found: AppSystemOffer = files === null ? { kind: "failed" } : { kind: "none" };
      for (const file of files ?? []) {
        // A file not read (refused, gone) is a failure, never "no theme": the next one is tried.
        const css = await appFile(file).then(
          (text) => ({ read: true as const, text }),
          () => ({ read: false as const }),
        );
        if (css.read && css.text !== null) {
          found = { kind: "found", file, css: css.text };
          break;
        }
        found = { kind: "failed" };
      }
      if (current) setOffer(found);
    })();
    return () => {
      current = false;
    };
  }, [appFile, appFiles, reads]);
  return codeFolder === null ? null : offer;
}
