import type { ProviderSendTurnInput } from "@t3tools/contracts";
import { isCompactCommandMessage } from "@t3tools/shared/userAsk";

/** A send that is Summarise: a standalone `/compact`, which an adapter answers as its own compaction. */
export const isCompactTurn = (
  input: Pick<ProviderSendTurnInput, "input" | "attachments">,
): boolean =>
  isCompactCommandMessage({
    role: "user",
    text: input.input ?? "",
    attachments: input.attachments,
  });
