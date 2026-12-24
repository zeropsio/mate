import { type ReactNode, useState } from "react";

import { InlineFold } from "../ui/opens";
import { Text } from "../ui/text";
import { cn } from "~/lib/utils";

import { FOLD_FADE_MASK, FOLD_HEIGHT } from "./messageFold";

/**
 * Another voice's words, long ones cut with a fade behind Show more, as a person's and the Mate's
 * own are (`foldsLikeAMessage`): one rule for every message.
 */
export function FoldedWords({
  folds,
  children,
}: {
  readonly folds: boolean;
  readonly children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const folded = folds && !expanded;
  return (
    <>
      <div
        className={folded ? cn("relative min-w-0 overflow-hidden", FOLD_HEIGHT) : "min-w-0"}
        data-words-folded={folded ? "true" : "false"}
        style={folded ? { WebkitMaskImage: FOLD_FADE_MASK, maskImage: FOLD_FADE_MASK } : undefined}
      >
        {children}
      </div>
      {folds ? (
        // A quiet line on the words' edge.
        <Text className="flex min-w-0 pt-1" render={<div />} variant="voice">
          <InlineFold aria-expanded={expanded} onClick={() => setExpanded((shown) => !shown)}>
            {expanded ? "Show less" : "Show more"}
          </InlineFold>
        </Text>
      ) : null}
    </>
  );
}
