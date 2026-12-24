/**
 * When a page may go without cutting off a renewal of the person's Zerops session. Zerops HQ's frame
 * renews a session that nears its end as soon as the page hears of it. A renewal spends its one-use
 * token at once, so a page that leaves before the answer signs the person out of every Zerops app.
 */
import type { ZeropsSessionClient } from "@zerops/session/session.client";

/** Where the boot entry leaves the promise that this page may go, for a page passed over (`PASS_OVER`). */
export const MAY_LEAVE = "__mateMayLeave";

/** The frame renews a session from this long before its end (`LEAD_MAX_MS` of the package), or later. */
const RENEWED_WITHIN_MS = 30 * 60_000;

/** Settles once no renewal is under way: at the first answer, or at the renewed session after it. */
export async function noRenewalUnderWay(
  client: Pick<ZeropsSessionClient, "ready" | "changes">,
  now: number,
): Promise<void> {
  // A frame that gave no answer renews nothing.
  const view = await client.ready().then(
    (answer) => answer,
    () => null,
  );
  if (view === null || Date.parse(view.expiresAt) - now > RENEWED_WITHIN_MS) return;
  await new Promise<void>((resolve) => {
    const stop = client.changes(() => {
      stop();
      resolve();
    });
  });
}
