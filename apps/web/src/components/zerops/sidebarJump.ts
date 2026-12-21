/**
 * What the left menu holds, for the jump box to find (`JumpBox.logic.ts`).
 *
 * The tree publishes it after every draw — its Mates, projects, changes and
 * stops, in its own order and scope — so the box finds exactly what the menu
 * shows and nothing it hides. Data only: what the box does with a find is its
 * own, read fresh when it acts.
 *
 * The index goes with the account it was drawn for.
 */
import { create } from "zustand";

import type { SidebarJumpIndex } from "./JumpBox.logic";
import { onAccountLifetimeClose } from "~/zerops/accountLifetime";

interface SidebarJumpState {
  /** Null until a menu drew once for this account. */
  readonly index: SidebarJumpIndex | null;
  readonly publish: (index: SidebarJumpIndex) => void;
}

export const useSidebarJump = create<SidebarJumpState>((set, get) => ({
  index: null,
  publish: (index) => {
    if (get().index !== index) set({ index });
  },
}));

onAccountLifetimeClose(() => {
  useSidebarJump.setState({ index: null });
});
