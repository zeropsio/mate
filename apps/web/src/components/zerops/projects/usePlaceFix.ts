import { useFixMates } from "~/zerops/fixMates";
import { useAskMateToFix } from "~/zerops/fixRequest";

import { placeLabel, type PlaceLine } from "./projectCard.logic";

/** The one verb on a place that is not well: the person's Mate, asked with the problem written. */
interface PlaceFix {
  readonly name: string;
  readonly onAsk: () => void;
}

/**
 * "Ask <Mate> to fix it" on a place that is not well: the person's own Mate in the project they
 * last talked to (`useFixMates`), its composer written with the problem — none where the person has
 * no Mate here.
 */
export function usePlaceFix(groupId: string): ((line: PlaceLine) => PlaceFix) | undefined {
  const fixer = useFixMates({ projectId: groupId, groupId })[0];
  const askToFix = useAskMateToFix();
  if (fixer === undefined) return undefined;
  return (line) => ({
    name: fixer.name,
    onAsk: () => {
      askToFix(fixer.mateProjectId, {
        what: `${placeLabel(line)}: ${line.words.join(", ")}`,
        ask: "Find out why and fix it.",
      });
    },
  });
}
