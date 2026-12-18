/**
 * The project page's Sites popovers: one place's and one Mate's. A place's lists the addresses
 * `useApplicationAddresses` reads for the project where it runs, each opening in a new tab and
 * copying on its button or on `c`. A Mate's shows its next release (`MateNextReleaseBody`). They
 * are read when opened.
 */
import { Suspense, useState, type ReactElement, type ReactNode } from "react";
import { appLazy } from "~/lib/appChunks";

import { Loading } from "../../ui/loading";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";

/** The open popover's code (`SitesOpen.tsx`) loads the first time one opens. */
const MateSitesOpen = appLazy(() =>
  import("./SitesOpen").then((module) => ({ default: module.MateSitesOpen })),
);
const SitesList = appLazy(() =>
  import("./SitesOpen").then((module) => ({ default: module.SitesList })),
);

/** One place's addresses: production, or the stage on this Zerops project. */
export function PlaceSites({
  groupId,
  projectId,
  name,
  trigger,
  children,
}: {
  readonly groupId: string;
  readonly projectId: string;
  readonly name: string;
  readonly trigger: ReactElement;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger render={trigger}>{children}</PopoverTrigger>
      <PopoverPopup
        align="end"
        aria-label={`Sites of ${name}`}
        collisionPadding={8}
        data-zerops-surface="place-sites"
        padding="none"
        side="bottom"
        sideOffset={6}
        width="lg"
      >
        {open ? (
          <Suspense
            fallback={
              <Loading className="flex h-6 items-center" label="Sites" quiet shape="line" />
            }
          >
            <SitesList groupId={groupId} projectId={projectId} />
          </Suspense>
        ) : null}
      </PopoverPopup>
    </Popover>
  );
}

/** One Mate's one link: the next release. */
export function MateSites({
  groupId,
  mateProjectId,
  name,
  trigger,
  children,
}: {
  readonly groupId: string;
  readonly mateProjectId: string;
  readonly name: string;
  readonly trigger: ReactElement;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger render={trigger}>{children}</PopoverTrigger>
      <PopoverPopup
        align="end"
        aria-label={`Sites of ${name}`}
        collisionPadding={8}
        data-zerops-surface="mate-sites"
        padding="compact"
        side="bottom"
        sideOffset={6}
      >
        {open ? (
          <Suspense
            fallback={
              <Loading
                className="flex h-6 items-center"
                label="The next release"
                quiet
                shape="line"
              />
            }
          >
            <MateSitesOpen groupId={groupId} mateProjectId={mateProjectId} />
          </Suspense>
        ) : null}
      </PopoverPopup>
    </Popover>
  );
}
