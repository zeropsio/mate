/**
 * Which place's addresses sheet is open: one sheet at a time, opened from the globe's popover,
 * Settings, the project's menu or the release review, and closed by the person. Each opening
 * targets one Zerops project: Production, a stage or a Mate's workspace.
 */
import { create } from "zustand";

export type AddressesPlaceKind = "production" | "stage" | "mate";

export interface AddressesSheetTarget {
  readonly orgId: string;
  readonly projectId: string;
  /** The application that supplies the place's name when the opener has only its id. */
  readonly groupId?: string;
  readonly place?: { readonly name: string; readonly kind: AddressesPlaceKind };
  /** Opened to add a domain: the sheet starts in its field. */
  readonly intent?: "add-domain";
  /** The domain whose details the sheet opens on. */
  readonly domain?: string;
}

interface AddressesSheetState {
  readonly target: AddressesSheetTarget | null;
  readonly open: (target: AddressesSheetTarget) => void;
  readonly close: () => void;
}

export const useAddressesSheet = create<AddressesSheetState>((set) => ({
  target: null,
  open: (target) => set({ target }),
  close: () => set({ target: null }),
}));
