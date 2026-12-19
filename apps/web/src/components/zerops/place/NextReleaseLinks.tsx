/** The `#N` every release surface leads a change with. */
import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";

import { Chip } from "~/components/ui/chip";

/** A change a release carries, by its `#N` in Merged's ink: how every release surface leads with it. */
export function ReleaseChangeChip({ number }: { readonly number: number }) {
  return (
    <Chip form="change" ink="own">
      {WORK_CARD_WORDS.number(number)}
    </Chip>
  );
}
