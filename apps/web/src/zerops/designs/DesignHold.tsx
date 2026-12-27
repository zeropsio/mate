/**
 * Holds a design's stream from a conversation's first frame, where its panel's tab names the design:
 * asked with the conversation's own reads, never after the design panel's code has come and its
 * canvas has mounted. The stream is the data layer's (`mateDesignAtom`), which the canvas reads
 * when it comes; this only shows it is wanted. Draws nothing, and is the only thing that renders
 * again as the design changes.
 */
import { useAtomValue } from "@effect/atom-react";
import { mateDesignAtom } from "@t3tools/client-runtime/data";

export function DesignHold(props: { readonly environmentId: string; readonly path: string }) {
  useAtomValue(mateDesignAtom({ environmentId: props.environmentId, path: props.path }));
  return null;
}
