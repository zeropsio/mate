import {
  mateKeyRefusedLine,
  RESTORE_AUTOMATED_ACCESS,
  RESTORE_PROJECT_ACCESS,
} from "@t3tools/client-runtime/zerops/candidates";
import { dayWords } from "@t3tools/shared/dateWords";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import type { MateHqKey } from "@t3tools/contracts";
import { formatShortTimestamp } from "../timestampFormat";
import { limitName } from "@t3tools/client-runtime/data/mateStatus";

/** A dated refusal is a record, never a claim about admission or work now. */
export function usageLimitHistoryWords(
  provider: string,
  at: string | null,
  resetsAt: string | null,
  mateName: string,
  timestampFormat: TimestampFormat,
  window?: string | null,
): string {
  const date = (iso: string) => dayWords(iso, "dayYear");
  const reset =
    resetsAt === null
      ? ""
      : `; reset ${formatShortTimestamp(resetsAt, timestampFormat)} ${date(resetsAt)}`;
  return `${mateName} hit ${limitName(provider, window)}${at === null ? "" : ` on ${date(at)}`}${reset}.`;
}

/** While HQ refuses the key for a safety rule nobody acts in the Mate (`actingIn`). */
const NOBODY_ACTS = "Until then, nobody can act here.";
/** Any other refusal leaves who acts as it was; only the link is down, so tickets wait. */
const SIGN_INS_WAIT = "New sign-ins wait until the key is accepted.";
/** A key only HQ refuses is not tried again on a timer: the Mate asks HQ again only then. */
const ASKS_AGAIN =
  "The key is checked again when the Mate's variables change in Platform or it restarts.";
/** After HQ's `4401` the Mate also asks Zerops on a timer and dials once Zerops takes the key. */
const COMES_BACK =
  "The Mate also checks its token on its own and connects once it is accepted again.";

/**
 * What HQ's word on the Mate's key tells the people in it: which part said no or did not answer,
 * and what its owner can do. The key is `ZCP_API_KEY` on the project's `zcp` service, read live.
 */
export function hqKeyWords(
  hqKey: MateHqKey,
  name: string,
  automated = false,
): { readonly headline: string; readonly secondary: string } {
  if (hqKey.state === "unresolved")
    return {
      headline: `${name}'s key couldn't be checked.`,
      secondary:
        "There was no answer. The Mate tries again on its own; new sign-ins wait until then.",
    };
  switch (hqKey.reason) {
    case "key_refused":
      return {
        headline: `${name}'s key was refused.`,
        secondary: `Its access token is no longer accepted. Its owner can set a new one as ZCP_API_KEY on the Zerops Control Plane service. ${SIGN_INS_WAIT} ${COMES_BACK}`,
      };
    case "key_without_project":
      return {
        headline: mateKeyRefusedLine(name, true),
        secondary: `${automated ? RESTORE_AUTOMATED_ACCESS : RESTORE_PROJECT_ACCESS} ${NOBODY_ACTS}`,
      };
    case "key_too_wide":
      return {
        headline: `${name}'s key isn't accepted.`,
        secondary: `Its access token isn't limited to this one project. Its owner can set one that is as ZCP_API_KEY on the Zerops Control Plane service. ${NOBODY_ACTS} ${ASKS_AGAIN}`,
      };
    case "key_not_sensitive":
      return {
        headline: `${name}'s key isn't accepted.`,
        secondary: `Its access token can be read in clear among the project's variables. Its owner can mark ZCP_API_KEY as sensitive in Platform. ${NOBODY_ACTS} ${ASKS_AGAIN}`,
      };
    case "not_a_mate":
      return {
        headline: "This project isn't set up as a Mate.",
        secondary: `${name}'s project is set up as neither a Mate nor a devstage, so it can't connect. ${SIGN_INS_WAIT} ${ASKS_AGAIN}`,
      };
    default:
      return {
        headline: `${name}'s key isn't accepted.`,
        secondary: `The reason given: ${hqKey.reason}. ${SIGN_INS_WAIT} ${ASKS_AGAIN}`,
      };
  }
}
