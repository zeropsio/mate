/** HQ's words of an ask of another Mate that waits, as a card and the `@` menu say them. */

/** HQ's words where the asked Mate is a person's Chief. */
const OWNER_SENDS = "Only its owner can send it.";

/**
 * Why a question to another Mate waits, on one short line: HQ says who cannot open the asked Mate's
 * project and who can send it in two sentences; the card keeps who lacks it and drops the rest, which
 * its Send (or its waiting line) already says; but that only its owner can send it, a Chief's, stays,
 * since another who works in both projects is shown the Send too. Words of another shape stand whole, never cut.
 */
export function peerAskWhy(reason: string): string {
  const lacks = /^(.+?) cannot open (.+?)'s project in Zerops and would read the answer\b/.exec(
    reason.trim(),
  );
  if (lacks === null) return reason;
  const ownerSends = reason.trim().endsWith(OWNER_SENDS) ? ` ${OWNER_SENDS}` : "";
  return `${lacks[1]} would read the answer but can't open ${lacks[2]}.${ownerSends}`;
}
