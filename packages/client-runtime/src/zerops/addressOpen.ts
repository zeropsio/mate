import type { ScopedThreadRef } from "@t3tools/contracts";
import { isBrowsableUrl } from "./mateParts.ts";

type AddressOpenPress = "open" | "arrow";

type AddressOpenTarget =
  | { readonly kind: "panel"; readonly conversation: ScopedThreadRef; readonly url: string }
  | { readonly kind: "mate"; readonly projectId: string; readonly url: string }
  | { readonly kind: "window"; readonly host: string }
  | { readonly kind: "new-tab"; readonly url: string };

/**
 * Picks a destination for an offered address and refuses URLs a browser link cannot open. Open
 * shows it beside: in this conversation's panel; a Mate's own address (Dev) away from that Mate's
 * conversation in its conversation's panel; elsewhere in the Mate bar window. The arrow opens a
 * new tab.
 */
export function addressOpenTarget(
  url: string | undefined,
  conversation: ScopedThreadRef | null,
  press: AddressOpenPress,
  own?: {
    /** The Mate whose computer serves the address. */
    readonly mate: string;
    /** The Mate whose conversation is open, if one is. */
    readonly conversationMate: string | undefined;
  },
): AddressOpenTarget | undefined {
  if (url === undefined || !isBrowsableUrl(url)) return undefined;
  if (press === "arrow") return { kind: "new-tab", url };
  if (own !== undefined && (conversation === null || own.mate !== own.conversationMate))
    return { kind: "mate", projectId: own.mate, url };
  return conversation === null
    ? { kind: "window", host: new URL(url).hostname }
    : { kind: "panel", conversation, url };
}
