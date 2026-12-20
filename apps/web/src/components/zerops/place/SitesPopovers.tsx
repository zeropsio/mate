/**
 * A Mate's main preview popover, on its card on the project page: what `MateMainPreview`
 * draws, read when opened. The Mate's menu holds the same pop as its second level
 * (`MateMainPreviewPop`).
 */
import { MAIN_PREVIEW_WORDS } from "@t3tools/client-runtime/zerops/mainPreview";
import { Suspense, useState, type ReactElement, type ReactNode } from "react";
import { appLazy } from "~/lib/appChunks";

import { LeaveDialogContext } from "../gitBrowser/GitBrowserLink";
import { Loading } from "../../ui/loading";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";

/** The open popover's code (`SitesOpen.tsx`) loads the first time one opens. */
const MateSitesOpen = appLazy(() =>
  import("./SitesOpen").then((module) => ({ default: module.MateSitesOpen })),
);

/**
 * One Mate's main preview as its pop draws it, its code loaded the first time one shows: `menu`
 * where the Mate's menu names the Mate around it.
 */
export function MateMainPreviewPop({
  groupId,
  mateProjectId,
  form = "pop",
}: {
  readonly groupId: string;
  readonly mateProjectId: string;
  readonly form?: "pop" | "menu";
}) {
  return (
    <Suspense
      fallback={
        <Loading
          className="flex h-6 items-center"
          label={MAIN_PREVIEW_WORDS.section}
          quiet
          shape="line"
        />
      }
    >
      <MateSitesOpen form={form} groupId={groupId} mateProjectId={mateProjectId} />
    </Suspense>
  );
}

/** One Mate's main preview. */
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
        aria-label={MAIN_PREVIEW_WORDS.title(name)}
        collisionPadding={8}
        data-zerops-surface="mate-sites"
        padding="compact"
        side="bottom"
        sideOffset={6}
      >
        {open ? (
          // A site opened beside the chat from its tiles closes it, so the panel shows.
          <LeaveDialogContext
            value={() => {
              setOpen(false);
            }}
          >
            <MateMainPreviewPop groupId={groupId} mateProjectId={mateProjectId} />
          </LeaveDialogContext>
        ) : null}
      </PopoverPopup>
    </Popover>
  );
}
