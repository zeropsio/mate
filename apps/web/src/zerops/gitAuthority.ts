import { hqRefusalWords } from "@t3tools/client-runtime/zerops/hq";
import type { HqOfferState } from "@t3tools/shared/hqOffers";

/**
 * What stands where the way to connect would, for a person HQ does not let change remotes
 * (`HQ_REMOTE_WRITE_VERB`): who can, HQ's refusal, or that HQ has not said; null for one it does.
 */
export function mirrorAuthorityLine(offer: HqOfferState): string | null {
  switch (offer.kind) {
    case "allowed":
      return null;
    case "refused":
      return offer.reason === "not_structure_writer"
        ? "Only an Owner or Admin of the organization can connect this project's code to GitHub."
        : hqRefusalWords({ code: "forbidden", reason: offer.reason });
    case "unknown":
      return "It isn't known yet whether you can connect this project's code to GitHub.";
    case "unreadable":
      return `Couldn't read ${offer.source}.`;
  }
}
