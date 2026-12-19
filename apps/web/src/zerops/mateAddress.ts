/**
 * The addresses a new Mate's pages show stay valid for the life of what they name, on any device
 * (Karel #1172): each is one its owner resolves — HQ for a birth and its Mate, the Mate's server for
 * a conversation — never an id only this browser holds.
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { birthAddressOf } from "@t3tools/client-runtime/data";
import type { BirthAddress } from "@t3tools/client-runtime/data";

import type { DraftId } from "~/composerDraftId";
import type { MatePageOpening } from "./matePageOpening";
import { useSharedBirthState } from "./sharedBirths";

/**
 * Where a New project's address (`/mate/new/$birthId`) leads: its birth while HQ lists it, the
 * Mate its hello ended it in once HQ keeps only that Mate's birth id, or nowhere HQ answers for.
 */
export function useBirthAddress(birthId: string): BirthAddress {
  return birthAddressOf(useSharedBirthState(), birthId);
}

type ReadyConversation = Extract<MatePageOpening, { readonly kind: "ready" }>["conversation"];

/**
 * Where a ready opening shows its conversation: one the server holds at its own address; a draft,
 * whose id only this browser resolves, in place under the Mate's own address (`/mate/$projectId`),
 * which a reload and any device open, until the server holds it.
 */
export type ReadyConversationPlace =
  | { readonly kind: "its-address"; readonly thread: ScopedThreadRef }
  | { readonly kind: "in-place"; readonly draftId: DraftId; readonly thread: ScopedThreadRef };

export function readyConversationPlace(conversation: ReadyConversation): ReadyConversationPlace {
  return conversation.kind === "draft"
    ? { kind: "in-place", draftId: conversation.id, thread: conversation.thread }
    : { kind: "its-address", thread: conversation.thread };
}
