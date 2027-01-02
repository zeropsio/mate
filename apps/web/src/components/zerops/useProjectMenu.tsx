/** A project's menu where its name stands alone (the app bar), opened under it by a right press. */
import { Suspense, useState, type MouseEvent, type ReactNode } from "react";

import { appLazy } from "~/lib/appChunks";

/** Its code comes once the page has settled. */
const ProjectMenu = appLazy(() =>
  import("./PressMenus").then(({ ProjectMenu }) => ({ default: ProjectMenu })),
);

export function useProjectMenu(
  groupId: string | null,
  name: string | null,
): {
  /** The project's right press; none where there is no project. */
  readonly open: ((event: MouseEvent<HTMLElement>) => void) | undefined;
  /** The menu, mounted by who draws the name. */
  readonly menu: ReactNode;
} {
  const [pressed, setPressed] = useState<HTMLElement | null>(null);
  if (groupId === null) return { open: undefined, menu: null };
  return {
    open: (event) => {
      event.preventDefault();
      // The bar around it opens the conversation's own menu.
      event.stopPropagation();
      setPressed(event.currentTarget);
    },
    menu:
      pressed === null ? null : (
        <Suspense fallback={null}>
          <ProjectMenu
            groupId={groupId}
            name={name}
            onClose={() => setPressed(null)}
            within={pressed}
          />
        </Suspense>
      ),
  };
}
