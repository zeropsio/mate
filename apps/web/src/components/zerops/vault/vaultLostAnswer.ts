/** A vault write whose answer was lost, read off the vault itself. */
import type { AccountOperations } from "~/zerops/accountOperations";
import { vaultOutcome } from "./vaultOutcome.logic";

type Outcome = NonNullable<ReturnType<typeof vaultOutcome>>;

/** How often, and how many times, the vault is read after a lost answer: half a minute. */
const LOOK_MS = 5_000;
const LOOKS = 6;

/**
 * A write whose answer was lost, read off the vault itself: read again (`lookAgain`) and the write
 * asked about by what it shows, never sent again, until the vault shows it or half a minute went
 * by; then it is still not known.
 */
export async function readWhetherItStands(
  operations: Pick<AccountOperations, "askAgain" | "readProgress">,
  requestId: string,
  lost: Outcome,
  lookAgain: () => void,
  wait: () => Promise<void> = () => new Promise((resolve) => setTimeout(resolve, LOOK_MS)),
): Promise<Outcome> {
  let outcome = lost;
  for (let look = 0; look < LOOKS && !outcome.ok && outcome.unsure === true; look++) {
    lookAgain();
    await wait();
    await operations.askAgain(requestId);
    outcome = vaultOutcome(operations.readProgress(requestId)) ?? outcome;
  }
  return outcome;
}
