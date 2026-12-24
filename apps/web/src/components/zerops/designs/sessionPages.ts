/**
 * A design session's pages as `desktopOf` reads them: its screens, and what each says of itself
 * (its title and width) once it is read. Every reader in the canvas asks through this one, so a
 * page drawn by hand at a phone's width and named "Home, phone" is Home's phone page everywhere.
 */
import type { DesignPages } from "@t3tools/shared/design/format";

import type { DesignSession } from "./designSession";

export const sessionPages = (session: Pick<DesignSession, "screens" | "tree">): DesignPages => {
  const screens = new Set(session.screens);
  return {
    has: (file) => screens.has(file),
    keys: () => screens,
    self: (file) => {
      const head = session.tree(file)?.head;
      return head === undefined ? null : { name: head.title, width: head.width };
    },
  };
};
