import type { ComponentProps } from "react";

import type { GeneralSection } from "~/components/settingsNext/GeneralSection";

type Props = ComponentProps<typeof GeneralSection>;

/** An Owner of mateweb: the organization offers Rename and Delete. */
export const ownerGeneral: Props = {
  groupId: "mateweb",
  name: "mateweb",
  actions: ["rename", "delete"],
};

/** An Owner of Kanboard. */
export const kanboardGeneral: Props = {
  groupId: "kanboard",
  name: "Kanboard",
  actions: ["rename", "delete"],
};

/** An Owner of p2-empty, nothing set up yet. */
export const p2emptyGeneral: Props = {
  groupId: "p2empty",
  name: "p2-empty",
  actions: ["rename", "delete"],
};

/** A Reader of xyz: offered neither. */
export const readerGeneral: Props = { groupId: "xyz", name: "xyz", actions: [] };

/** The name while HQ has not said it. */
export const readingGeneral: Props = { groupId: "mateweb", name: undefined, actions: ["rename"] };
