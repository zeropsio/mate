import type { ScopedThreadRef } from "@t3tools/contracts";
import { isBrowsableUrl } from "./mateParts.ts";

type AddressOpenPress = "open" | "arrow";

type AddressOpenTarget =
  | { readonly kind: "panel"; readonly conversation: ScopedThreadRef; readonly url: string }
  | { readonly kind: "window"; readonly host: string }
  | { readonly kind: "new-tab"; readonly url: string };

/** Picks a destination for an offered address and refuses URLs a browser link cannot open. */
export function addressOpenTarget(
  url: string | undefined,
  conversation: ScopedThreadRef | null,
  press: AddressOpenPress,
): AddressOpenTarget | undefined {
  if (url === undefined || !isBrowsableUrl(url)) return undefined;
  if (press === "arrow") return { kind: "new-tab", url };
  return conversation === null
    ? { kind: "window", host: new URL(url).hostname }
    : { kind: "panel", conversation, url };
}
